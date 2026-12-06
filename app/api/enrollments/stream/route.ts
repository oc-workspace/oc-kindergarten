// 入园状态推送（轮询性能优化方案第二步）：只推给这个主人自己，内容只有「哪条申请变了」，入园页收到后重拉一次。
// 发的时刻：配对成功、MCP 密钥第一次被用、MCP 宝宝改了入园资料、主人确认入园、收到第一个活动事件、归档 / 暂停 / 恢复 / 删除。
import { NextResponse } from 'next/server';

import { listAgentEnrollments } from '@/lib/agent-enrollments';
import { durableLiveEvents, type EnrollmentUpdate } from '@/lib/durable-live-events';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const encoder = new TextEncoder();

/** 已经确认入园、但还没收到活动事件的宝宝：它的第一个事件到了就通知入园页。 */
async function agentsAwaitingFirstEvent(parentUserId: string): Promise<Map<string, string>> {
  const enrollments = await listAgentEnrollments(parentUserId);
  const ids = new Map<string, string>();
  for (const enrollment of enrollments) {
    const agentId = enrollment.agent?.agentId;
    if (enrollment.status === 'active' && agentId && !enrollment.readiness?.liveEventReceived) ids.set(agentId, enrollment.id);
  }
  return ids;
}

export async function GET(request: Request) {
  const parentUserId = await authenticatedParentUserId();
  if (!parentUserId) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  let awaitingFirstEvent = await agentsAwaitingFirstEvent(parentUserId);
  const cleanups: Array<() => void> = [];
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    cleanups.forEach((cleanup) => cleanup());
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(': enrollment updates\n\n'));
      const send = (update: Omit<EnrollmentUpdate, 'parentUserId'>) => {
        try {
          controller.enqueue(
            encoder.encode(
              `event: enrollment.updated\ndata: ${JSON.stringify({ enrollmentId: update.enrollmentId, reason: update.reason })}\n\n`,
            ),
          );
        } catch {
          close();
        }
      };

      cleanups.push(
        durableLiveEvents.subscribeEnrollmentUpdates(parentUserId, (update) => {
          send(update);
          // 确认入园、恢复等之后，等第一个事件的宝宝可能变了
          void agentsAwaitingFirstEvent(parentUserId)
            .then((ids) => {
              awaitingFirstEvent = ids;
            })
            .catch(() => {
              // 刷新失败时沿用旧名单
            });
        }),
      );
      cleanups.push(
        durableLiveEvents.subscribeAgentEvents(({ event }) => {
          const agentId = (event as { agentId?: unknown }).agentId;
          if (typeof agentId !== 'string') return;
          const enrollmentId = awaitingFirstEvent.get(agentId);
          if (!enrollmentId) return;
          awaitingFirstEvent.delete(agentId);
          send({ enrollmentId, reason: 'first_event' });
        }),
      );

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': keep-alive\n\n'));
        } catch {
          close();
        }
      }, 15000);
      cleanups.push(() => clearInterval(heartbeat));
    },
    cancel() {
      close();
    },
  });

  request.signal.addEventListener('abort', close);

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
