'use client';

import ClassroomGamePanel from '@/components/ClassroomGamePanel';
import type { ClassroomZoneLink } from '@/lib/classroom-zone-links';

/** 新手学习区、Skill 分享区：在教室的游戏面板里用 iframe 打开对应页面。 */
export default function ClassroomZonePanel({
  zone,
  onClose,
}: {
  zone: ClassroomZoneLink;
  onClose: () => void;
}) {
  return (
    <ClassroomGamePanel
      panelKey={zone.id}
      title={zone.panelTitle}
      variant={zone.id}
      openHref={zone.href}
      onClose={onClose}
    >
      <iframe className="zonePanelFrame" src={zone.href} title={zone.panelTitle} />
    </ClassroomGamePanel>
  );
}
