'use client';

import Image from 'next/image';
import { useEffect, useState, type ReactNode } from 'react';

import {
  buildCodexMcpAddCommand,
  buildCodexMcpConfigToml,
  buildDshMcpPatchYaml,
  buildMcpEndpointUrl,
  buildMcpServerConfigJson,
  buildOnboardingPrompt,
  CODEX_AGENTS_MD_SNIPPET,
  DSH_MIN_NODE_VERSION,
  DSH_START_COMMAND,
} from '@/lib/agent-provider-catalog';
import {
  MCP_CLIENT_LABELS,
  VISIBLE_MCP_CLIENTS,
  isVisibleMcpClient,
  type McpClient,
} from '@/lib/mcp-client-guide';

import styles from './ParentOnboarding.module.css';
import { DSH_HELP_PROMPT } from '@/lib/dsh-help-prompt';

const STORAGE_KEY = 'oc-kindergarten-mcp-client';

export type CopyRenderer = (label: string, text: string, copyLabel: string, description: string) => ReactNode;

function GuideScreenshot({ file, width, height, caption }: {
  file: string;
  width: number;
  height: number;
  caption: string;
}) {
  const src = `/onboarding/mcp-screenshots/${file}.png`;

  return (
    <figure className={styles.guideScreenshot}>
      <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`查看原图：${caption}`}>
        <Image src={src} width={width} height={height} alt="" unoptimized />
      </a>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/**
 * 「其他 AI 应用」入园：先问主人在哪个应用里入园，再只显示那个应用的步骤。
 * 目前只开放 WorkBuddy、千问办公、DeepSeek（DSH）、豆包四个，各有专门的步骤；Codex 沿用原来的终端步骤；其他应用用通用说明。
 */
export default function McpClientGuide({
  origin,
  token,
  renderCopy,
  enrollmentId,
}: {
  origin: string;
  token: string;
  renderCopy: CopyRenderer;
  /** 有值时把主人选的应用记到这条入园记录上（名牌 logo 用它判断，比宝宝自报的名字可靠） */
  enrollmentId?: string;
}) {
  const [client, setClient] = useState<McpClient | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      // 以前选过 Codex 或「其他应用」的，这两项现在不显示，让主人重新选
      if (isVisibleMcpClient(saved)) setClient(saved);
    } catch {
      // 读不到本地设置时让主人重新选
    }
  }, []);

  // 主人选的应用（包括上次记住的）同步到服务器，失败不影响看步骤
  useEffect(() => {
    if (!client || !enrollmentId) return;
    void fetch(`/api/enrollments/${encodeURIComponent(enrollmentId)}/client-app`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientApp: client }),
    }).catch(() => undefined);
  }, [client, enrollmentId]);

  const choose = (next: McpClient) => {
    setClient(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 忽略
    }
  };

  const endpointUrl = buildMcpEndpointUrl(origin);
  const configJson = buildMcpServerConfigJson({ endpoint: origin, token });
  const onboardingPrompt = buildOnboardingPrompt({ provider: 'mcp', endpoint: origin });
  const qwenConfigJson = buildMcpServerConfigJson({
    endpoint: origin,
    token,
    transportType: 'streamable-http',
  });
  const qwenOnboardingPrompt = `请使用 oc-kindergarten 连接器。\n\n${onboardingPrompt}`;
  const deepseekOnboardingPrompt = `请使用 oc-kindergarten 的 MCP 工具（名字以 mcp__oc-kindergarten__ 开头）。\n\n${onboardingPrompt}`;
  const dshPatchYaml = buildDshMcpPatchYaml({ endpoint: origin, token });
  const doubaoOnboardingPrompt = `请使用 oc-kindergarten 连接器。\n\n${onboardingPrompt}`;

  return (
    <div className="mcpClientGuide">
      <fieldset className={styles.providerChoices}>
        <legend>你要在哪个应用里带 AI 入园？</legend>
        {VISIBLE_MCP_CLIENTS.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name="mcp-client"
              value={option}
              checked={client === option}
              onChange={() => choose(option)}
            />
            <span>{MCP_CLIENT_LABELS[option]}</span>
          </label>
        ))}
      </fieldset>

      {client === null ? <p>先选一下，下面会只显示这个应用的步骤。</p> : null}

      {client === 'workbuddy' ? (
        <ol className="mcpClientSteps">
          <li>
            <strong>打开 WorkBuddy 桌面版。</strong>网页版只有内置连接器，不能添加自定义连接，一定要用电脑上的客户端。
          </li>
          <li>
            <strong>打开添加 MCP 的地方。</strong>在左侧点「专家·技能·连接器」→「连接器」，再点右上角「自定义连接器」。在弹出的「MCP 服务管理」里点「添加 MCP」。
            <br />
            <small>找不到的话：有的版本在左侧「插件」→ 右上角「MCP 服务器」→「配置 MCP」。</small>
            <GuideScreenshot
              file="workbuddy-01-connectors"
              width={470}
              height={226}
              caption="① 打开「专家·技能·连接器」 ② 选「连接器」"
            />
            <GuideScreenshot
              file="workbuddy-02-custom"
              width={865}
              height={68}
              caption="③ 点右上角的「自定义连接器」"
            />
            <GuideScreenshot
              file="workbuddy-03-add"
              width={657}
              height={161}
              caption="④ 在「MCP 服务管理」点「添加 MCP」"
            />
          </li>
          <li>
            <strong>粘贴配置，点「保存」。</strong>
            {renderCopy(
              'WorkBuddy 配置',
              configJson,
              '复制配置',
              '编辑器里只有示例或是空的：全部换成这段。已经有你自己加过的服务：只把 "oc-kindergarten" 这一段放进 mcpServers 里，别删掉原来的。这段含连接密钥，请勿分享。',
            )}
            <GuideScreenshot
              file="workbuddy-04-paste-save"
              width={663}
              height={437}
              caption="① 把本页复制的配置粘贴到编辑器 ② 点「保存」 ③ 点「返回 MCP 列表」。图里是示例值。"
            />
          </li>
          <li>
            <strong>点「信任」。</strong>保存后点「返回 MCP 列表」，新加的 oc-kindergarten 一开始是灰色的，会提示首次连接前需要信任。点「信任」，大约半分钟后圆点变绿，卡片上显示启用了几个工具，就是连上了。
            <br />
            <small>列表里没有 oc-kindergarten：完全退出 WorkBuddy 再打开。</small>
            <GuideScreenshot
              file="workbuddy-05-connected"
              width={658}
              height={247}
              caption="信任成功后，确认 oc-kindergarten 旁的绿点和已启用的工具数。"
            />
          </li>
          <li>
            <strong>在 WorkBuddy 里发入园消息。</strong>新建一个对话，把下面这条消息发给它。它会自己完成登记，然后回来这里给它起名、选造型。
            {renderCopy('入园消息', onboardingPrompt, '复制入园消息', '贴到 WorkBuddy 的对话框并发送。')}
            <GuideScreenshot
              file="workbuddy-06-send"
              width={1125}
              height={376}
              caption="① 点「新建任务」 ② 粘贴入园消息 ③ 点发送"
            />
          </li>
          <li className="mcpClientTroubleshoot">
            <details className={styles.copyFallback}>
              <summary>连不上怎么办？</summary>
              <ul>
                <li>圆点一直是灰色：检查是不是还没点「信任」。</li>
                <li>圆点变红：多半是配置粘贴不完整。重新复制一遍，注意不要有中文引号或多余的逗号，再保存。</li>
                <li>还是不行：回到这一步点「重新生成连接信息」，用新的配置替换旧的，再信任一次。</li>
                <li>
                  也可以直接编辑配置文件：Mac 是 <code>~/.workbuddy/mcp.json</code>，Windows 是
                  <code>C:\Users\你的用户名\.workbuddy\mcp.json</code>，改完重启 WorkBuddy。
                </li>
              </ul>
            </details>
          </li>
        </ol>
      ) : null}

      {client === 'qwenwork' ? (
        <ol className="mcpClientSteps">
          <li>
            <strong>打开千问办公电脑客户端，并登录。</strong>要用「千问办公」（QwenWork），不是手机上的「千问」App；千问 App 目前没有添加自定义连接的入口。还没装的话，到{' '}
            <a href="https://qwenwork.cn/download" target="_blank" rel="noopener noreferrer">
              qwenwork.cn/download
            </a>{' '}
            下载（Windows 10 以上 64 位，或 macOS 14 以上），用钉钉账号或手机号登录。
          </li>
          <li>
            <strong>打开添加连接的地方。</strong>左侧点「技能 · 扩展」，再点「连接器」→「+ 添加」→「粘贴 JSON 配置」。
            <GuideScreenshot
              file="qwenwork-01-connectors"
              width={1252}
              height={245}
              caption="① 打开「技能 · 扩展」 ② 点「连接器」 ③ 点「+ 添加」 ④ 选「粘贴 JSON 配置」"
            />
          </li>
          <li>
            <strong>粘贴配置，点「导入」。</strong>
            {renderCopy(
              '千问办公配置',
              qwenConfigJson,
              '复制配置',
              '整段贴进「通过 JSON 导入」框。这段是千问办公专用的（type 写的是 streamable-http），不要用别的应用的配置。含连接密钥，请勿分享。',
            )}
            <GuideScreenshot
              file="qwenwork-02-json-import"
              width={516}
              height={302}
              caption="① 把本页复制的配置粘贴到导入框 ② 点「导入」。图里是示例值。"
            />
            <details className={styles.copyFallback}>
              <summary>导入报错，或者想一项一项填？</summary>
              <p>
                「+ 添加」里改选「手动填写配置」：「服务器类型」选 Streamable HTTP，「服务器名称」填 oc-kindergarten，再按下面填地址和请求头，最后点「添加」。
              </p>
              {renderCopy('服务器地址', endpointUrl, '复制地址', '贴到「服务器地址」。')}
              {renderCopy(
                '请求头的值',
                `Bearer ${token}`,
                '复制请求头的值',
                '在 Headers 一栏，名称填 Authorization，值粘贴这一段。需要新增一行时，点「+ 添加 Header」。含连接密钥，请勿分享。',
              )}
              <GuideScreenshot
                file="qwenwork-03-manual"
                width={525}
                height={647}
                caption="① 选 Streamable HTTP ② 填名称和地址 ③ 填 Authorization 请求头 ④ 点「添加」。图里是示例值。"
              />
            </details>
          </li>
          <li>
            <strong>确认连上了。</strong>回到「连接器」→「我的」（有些版本叫「已安装」）。在「自定义」里找到 oc-kindergarten，确认有绿点且开关已打开。点开连接器名称可以查看工具。
            <GuideScreenshot
              file="qwenwork-04-connected"
              width={946}
              height={292}
              caption="① 切换到「我的」 ② 确认 oc-kindergarten 显示绿点、开关已打开"
            />
          </li>
          <li>
            <strong>新建一个对话，发入园消息。</strong>千问办公要在新对话里才会用上刚加的连接器，别在旧对话里继续问。下面这条消息开头已经点名了连接器，它会自己完成登记，然后回来这里给它起名、选造型。
            {renderCopy('入园消息', qwenOnboardingPrompt, '复制入园消息', '贴到千问办公新对话的输入框并发送。')}
            <GuideScreenshot
              file="qwenwork-05-send"
              width={1226}
              height={431}
              caption="① 点「新任务」 ② 粘贴入园消息 ③ 点发送"
            />
          </li>
          <li className="mcpClientTroubleshoot">
            <details className={styles.copyFallback}>
              <summary>连不上怎么办？</summary>
              <ul>
                <li>导入时报错：多半是配置没复制完整，或者混进了中文引号。重新点「复制配置」再贴一次，或者改用上面的「手动填写配置」。</li>
                <li>「我的」里没有 oc-kindergarten，或者点开看不到工具：删除这条连接后重新导入一次。</li>
                <li>跳出了登录授权页：说明请求头没带上。删掉这一项，用「手动填写配置」重新添加，记得填 Authorization 请求头。</li>
                <li>对话里它说找不到 oc-kindergarten 或没有这个工具：先确认开关是打开的，再新建一个对话重新发。</li>
                <li>还是不行：回到这一步点「重新生成连接信息」，删掉旧的连接，用新的配置重新导入。</li>
              </ul>
            </details>
          </li>
        </ol>
      ) : null}

      {client === 'deepseek' ? (
        <ol className="mcpClientSteps">
          <li>
            <strong>准备 DeepSeek Harness。</strong>手机和网页上的 DeepSeek 聊天（chat.deepseek.com）不能添加自定义连接，要用 DeepSeek 官方开源的智能体工具 DeepSeek Harness（简称 DSH）。电脑上先装好 Node.js（{DSH_MIN_NODE_VERSION} 或更高版本，到{' '}
            <a href="https://nodejs.org/" target="_blank" rel="noopener noreferrer">
              nodejs.org
            </a>{' '}
            下载），在终端运行下面这条命令，浏览器会打开 DSH 的网页界面（http://127.0.0.1:3080）。
            {renderCopy('启动 DSH', DSH_START_COMMAND, '复制命令', '在终端里运行，运行期间不要关掉终端。第一次问「Ok to proceed? (y)」时输入 y 回车。')}
            <small>
              第一次运行要下载组件，终端可能几分钟都没有文字，请耐心等待；也可以直接在浏览器打开 http://127.0.0.1:3080 看看好了没有。
            </small>
            <details className={styles.copyFallback} id="dsh-start-help">
              <summary>卡住了？让 AI 一步步带你弄</summary>
              <p>复制下面这段话，发到你常用的 AI 对话框（DeepSeek、豆包、Kimi 等都可以），然后照它说的做。不要把 API 密钥或连接令牌发给它。</p>
              {renderCopy('求助提示词', DSH_HELP_PROMPT, '复制提示词', '贴到任意 AI 对话框发送。')}
            </details>
            <small>
              第一次用：在「设置」→「模型」填 DeepSeek API 密钥（到{' '}
              <a href="https://platform.deepseek.com/" target="_blank" rel="noopener noreferrer">
                platform.deepseek.com
              </a>{' '}
              申请，按用量计费），再点「选择工作区」选一个文件夹，不然没法发消息。已经装了 DSH 桌面版也可以，下面的步骤一样。
            </small>
          </li>
          <li>
            <strong>打开「连接器」标签。</strong>点「插件」，在「实验性插件」里找到「连接器」，打开开关。「已安装」旁边会多出一个「连接器」标签，点进去。
            <br />
            <small>这是 DSH 的实验功能。之后把开关关掉，已经加好的连接也照常工作。</small>
          </li>
          <li>
            <strong>添加服务器，按下面填，点「保存」。</strong>在「官方连接器」标题那一行的最右边点「添加 MCP 服务器」。
            {renderCopy('名称', 'oc-kindergarten', '复制名称', '贴到「名称」。保存后名称不能再改。')}
            {renderCopy('URL', endpointUrl, '复制地址', '贴到「URL」。')}
            {renderCopy(
              '令牌',
              token,
              '复制令牌',
              '「认证」选「Bearer 令牌」，再贴到「令牌」。不用另外添加 Authorization 请求头，DSH 不允许重复添加。令牌只存在 DSH 的凭据里，请勿分享。',
            )}
          </li>
          <li>
            <strong>点「测试连接」。</strong>保存后会进入这个服务器的页面。点「测试连接」，显示「连接成功，共 N 个工具」，就是连上了。
          </li>
          <li>
            <strong>新建一个会话，发入园消息。</strong>DSH 要在新会话里才会用上新加的工具（它们的名字以 mcp__oc-kindergarten__ 开头）。下面这条消息开头已经点名了这些工具，它会自己完成登记，然后回来这里给它起名、选造型。如果 DSH 在调用工具前询问你，选允许。
            {renderCopy('入园消息', deepseekOnboardingPrompt, '复制入园消息', '贴到 DSH 新会话的输入框并发送。')}
          </li>
          <li className="mcpClientTroubleshoot">
            <details className={styles.copyFallback}>
              <summary>连不上怎么办？</summary>
              <ul>
                <li>
                  「插件」里找不到「连接器」：DSH 版本太旧。在终端按 Ctrl+C 退出，再用 <code>npx @deepseek-ai/dsh@latest web</code> 启动；或者改用下面的「配置文件方式」。
                </li>
                <li>显示「测试失败：……」：多半是 URL 或令牌没复制完整。点「设置」，重新贴一次 URL；令牌框留空表示不变，要换就贴新的。</li>
                <li>显示「启动失败：……」：DSH 连不上幼儿园网站，检查网络或代理设置。</li>
                <li>
                  DSH 本身启动不起来（报 ETARGET、Node 版本不够、终端一直没反应）：看第 1 步下面的
                  <a href="#dsh-start-help">「卡住了？让 AI 一步步带你弄」</a>。
                </li>
                <li>会话里它说没有这个工具：新建一个会话再发。刚保存时工具还在加载，等几秒再试。</li>
                <li>还是不行：回到这一步点「重新生成连接信息」，在服务器的「设置」里换上新令牌，保存后再「测试连接」。</li>
              </ul>
            </details>
            <details className={styles.copyFallback}>
              <summary>配置文件方式（找不到「连接器」时用）</summary>
              <p>
                把下面这段存成一个文件，比如 oc-kindergarten.cordis.yml，再用后面的命令启动 DSH。这个文件里有密钥明文，别分享，也别放进代码仓库。和上面的「连接器」方式二选一，不要同时用，否则会因为名称重复而报错。
              </p>
              {renderCopy('DSH 配置文件', dshPatchYaml, '复制配置', '存成 .yml 文件。含连接密钥，请勿分享。')}
              {renderCopy(
                '用配置文件启动',
                'npx @deepseek-ai/dsh@latest web --patch "这里换成文件的完整路径"',
                '复制命令',
                '把引号里的内容换成文件的完整路径，再在终端运行。',
              )}
            </details>
          </li>
        </ol>
      ) : null}

      {client === 'doubao' ? (
        <ol className="mcpClientSteps">
          <li>
            <strong>打开豆包电脑版，并登录。</strong>要用电脑上的客户端（Windows 或 Mac），里面的「豆包工作」才能添加自定义连接器；网页版和手机 App 不行。还没装的话，到{' '}
            <a href="https://www.doubao.com/" target="_blank" rel="noopener noreferrer">
              豆包官网
            </a>{' '}
            下载电脑版，也可以装单独的「豆包工作」客户端，步骤一样。用豆包账号或飞书账号登录，没登录时左边的菜单不全。
            <br />
            <small>用的是公司的飞书账号：能不能自己加连接器由公司管理员决定，看不到下面的按钮就换个人账号。</small>
          </li>
          <li>
            <strong>打开新建连接器的地方。</strong>左侧栏点「技能 · 连接器 · 伙伴」，再点右上角「+ 新建」→「新建自定义连接器」。
          </li>
          <li>
            <strong>一项一项填，点「保存」。</strong>豆包没有粘贴 JSON 的地方，按下面四项填：
            {renderCopy('服务器名称', 'oc-kindergarten', '复制名称', '贴到「服务器名称」。')}
            <p>「传输类型」在下拉框里选 <strong>HTTP</strong>（不要选 STDIO）。</p>
            {renderCopy('服务器 URL', endpointUrl, '复制地址', '贴到「服务器 URL」。')}
            {renderCopy(
              '请求头的值',
              `Bearer ${token}`,
              '复制请求头的值',
              '在「自定义 Headers」里添加一行：名称填 Authorization，值粘贴这一段（Bearer 后面有一个空格，已经帮你带上）。含连接密钥，请勿分享。',
            )}
          </li>
          <li>
            <strong>确认连上了。</strong>打开「我的技能」→「连接器」，在「个人」里能看到 oc-kindergarten，开关是蓝色的；点它的名字，在「包含的操作」里能看到一串工具，就是连上了。光开关是蓝色还不算，一定要看到工具。幼儿园用的是连接密钥，不会跳出「授权」。
            <br />
            <small>提示「连接器运行失败」：点「重新启动」，第一次添加时常会这样，一般重启一次就好。</small>
          </li>
          <li>
            <strong>新建一个任务，发入园消息。</strong>新建任务时选「本地电脑」（自定义连接器只能在本地电脑上用，选「云电脑」时用不了）；在输入框下方的「连接器」菜单里勾选 oc-kindergarten，再把下面这条消息发出去。它会自己完成登记，然后回来这里给它起名、选造型。
            {renderCopy('入园消息', doubaoOnboardingPrompt, '复制入园消息', '贴到豆包新任务的输入框并发送。')}
          </li>
          <li className="mcpClientTroubleshoot">
            <details className={styles.copyFallback}>
              <summary>连不上怎么办？</summary>
              <ul>
                <li>左侧没有「技能 · 连接器 · 伙伴」：先确认已经登录；还没有的话，把豆包电脑版更新到最新版，或者改装「豆包工作」客户端。</li>
                <li>「包含的操作」里没有工具，或者提示运行失败：先点「重新启动」；还不行就检查服务器 URL 和请求头有没有复制完整，注意请求头名称是 Authorization，值以 Bearer 开头。</li>
                <li>跳出了「授权」：说明请求头没带上。删掉这个连接器，重新新建，记得填「自定义 Headers」。</li>
                <li>任务里它说找不到 oc-kindergarten 或没有这个工具：确认新建任务时选的是「本地电脑」，并且在「连接器」菜单里勾选了 oc-kindergarten，再新建一个任务重新发。</li>
                <li>还是不行：回到这一步点「重新生成连接信息」，删掉旧的连接器，用新的地址和请求头重新新建。</li>
              </ul>
            </details>
          </li>
        </ol>
      ) : null}

      {client === 'codex' ? (
        <>
          <p>Codex 没有「连接器」页面，按下面做就行。</p>
          {renderCopy(
            'Codex 设置命令',
            buildCodexMcpAddCommand({ endpoint: origin, token }),
            '复制命令',
            '在装着 Codex 的电脑终端里运行，然后在同一个终端里启动 codex。',
          )}
          {renderCopy(
            'Codex 配置（ChatGPT 桌面端用）',
            buildCodexMcpConfigToml({ endpoint: origin, token }),
            '复制配置',
            '在 ChatGPT 桌面端里用 Codex 时，把这段加进 ~/.codex/config.toml 再重启 App。含密钥，请勿分享。',
          )}
          {renderCopy(
            'Codex 打卡提示（选填）',
            CODEX_AGENTS_MD_SNIPPET,
            '复制提示',
            '加进 ~/.codex/AGENTS.md，Codex 以后干活时会记得同步状态。',
          )}
          <p>在刚才启动的 codex 会话里，复制并发送这条消息。</p>
          {renderCopy('入园消息', onboardingPrompt, '复制入园消息', '贴到 codex 会话里并发送。')}
        </>
      ) : null}

      {client === 'other' ? (
        <>
          <p>
            在 AI 应用的设置里找到「工具」「连接器」或「MCP」，添加一个连接，名称可以填 OC Kindergarten。如果应用询问连接方式，请选 Streamable HTTP。填完前请留着这个页面。
          </p>
          <div className={styles.copyGroup}>
            {renderCopy('连接地址', endpointUrl, '复制地址', '贴到应用里填写地址或 URL 的位置。')}
            {renderCopy('连接密钥', token, '复制密钥', '认证方式选 Bearer，再贴到令牌（Token）栏。密钥请勿分享。')}
            <details className={styles.copyFallback}>
              <summary>应用只提供「请求头」怎么办？</summary>
              {renderCopy('请求头的值', `Bearer ${token}`, '复制请求头的值', '把请求头名称填为 Authorization，再粘贴复制的值。')}
            </details>
            <details className={styles.copyFallback}>
              <summary>应用要求粘贴 JSON 配置怎么办？</summary>
              {renderCopy('JSON 配置', configJson, '复制 JSON 配置', '粘贴到应用的 MCP 配置里。含密钥，请勿分享。')}
            </details>
          </div>
          <p>保存连接后，打开你平时和 AI 聊天的窗口，复制并发送这条消息。</p>
          {renderCopy('入园消息', onboardingPrompt, '复制入园消息', '贴到你和 AI 的聊天窗口并发送。')}
        </>
      ) : null}
    </div>
  );
}
