'use client';

import { useEffect, useState } from 'react';

import {
  CHARACTER_STYLE_3D_OPTIONS,
  DEFAULT_UI_SETTINGS,
  UI_ALPHA_LIMITS,
  UI_SETTING_LIMITS,
  UI_SETTINGS_EVENT,
  UI_SETTINGS_STORAGE_KEY,
  loadUiSettings,
  saveUiSettings,
  sanitizeUiSettings,
  type ClassroomUiSettings,
} from '@/lib/classroom-ui-settings';

/** 界面设置里的「弹窗外观」：调最近动态、宝宝档案等游戏弹窗的背景和文字透明度。 */
export default function ClassroomUiAppearanceControls() {
  const [settings, setSettings] = useState<ClassroomUiSettings>(DEFAULT_UI_SETTINGS);

  useEffect(() => {
    setSettings(loadUiSettings());
    const onChange = (event: Event) => setSettings(sanitizeUiSettings((event as CustomEvent).detail));
    const onStorage = (event: StorageEvent) => {
      if (event.key === UI_SETTINGS_STORAGE_KEY) setSettings(saveUiSettings(loadUiSettings()));
    };
    window.addEventListener(UI_SETTINGS_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UI_SETTINGS_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const update = (patch: Partial<ClassroomUiSettings>) => setSettings(saveUiSettings({ ...settings, ...patch }));
  const percent = (value: number) => `${Math.round(value * 100)}%`;

  return (
    <section className="uiAppearanceControls" aria-labelledby="ui-appearance-title">
      <h3 id="ui-appearance-title">🪟 弹窗外观</h3>
      <p className="uiAppearanceHint">「最近动态」「宝宝档案」等教室弹窗、名牌大小和 3D 宝宝风格，只保存在你这台设备的浏览器里，改了马上生效。</p>
      <label className="sunlightSliderField">
        <span>
          背景不透明度 <strong>{percent(settings.panelBackgroundAlpha)}</strong>
        </span>
        <input
          type="range"
          min={UI_ALPHA_LIMITS.panelBackgroundAlpha.min}
          max={UI_ALPHA_LIMITS.panelBackgroundAlpha.max}
          step={0.05}
          value={settings.panelBackgroundAlpha}
          onChange={(event) => update({ panelBackgroundAlpha: Number(event.target.value) })}
        />
      </label>
      <label className="sunlightSliderField">
        <span>
          文字不透明度 <strong>{percent(settings.panelTextAlpha)}</strong>
        </span>
        <input
          type="range"
          min={UI_ALPHA_LIMITS.panelTextAlpha.min}
          max={UI_ALPHA_LIMITS.panelTextAlpha.max}
          step={0.05}
          value={settings.panelTextAlpha}
          onChange={(event) => update({ panelTextAlpha: Number(event.target.value) })}
        />
      </label>
      <h3 className="uiAppearanceSubTitle">🏷 宝宝名牌大小</h3>
      <label className="sunlightSliderField">
        <span>
          2D 教室名牌 <strong>{percent(settings.nameTag2DScale)}</strong>
        </span>
        <input
          type="range"
          min={UI_SETTING_LIMITS.nameTag2DScale.min}
          max={UI_SETTING_LIMITS.nameTag2DScale.max}
          step={0.05}
          value={settings.nameTag2DScale}
          onChange={(event) => update({ nameTag2DScale: Number(event.target.value) })}
        />
      </label>
      <label className="sunlightSliderField">
        <span>
          3D 教室名牌 <strong>{percent(settings.nameTag3DScale)}</strong>
        </span>
        <input
          type="range"
          min={UI_SETTING_LIMITS.nameTag3DScale.min}
          max={UI_SETTING_LIMITS.nameTag3DScale.max}
          step={0.05}
          value={settings.nameTag3DScale}
          onChange={(event) => update({ nameTag3DScale: Number(event.target.value) })}
        />
      </label>
      <h3 className="uiAppearanceSubTitle">🧸 3D 宝宝风格</h3>
      <p className="uiAppearanceHint">男孩、女孩、无性别宝宝在 3D 教室里的样子，只影响你自己看到的画面。</p>
      <div className="uiStyleToggle" role="radiogroup" aria-label="3D 宝宝风格">
        {CHARACTER_STYLE_3D_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={settings.characterStyle3D === option.value}
            className={settings.characterStyle3D === option.value ? 'uiStyleOption uiStyleOptionActive' : 'uiStyleOption'}
            onClick={() => update({ characterStyle3D: option.value })}
          >
            <strong>{option.label}</strong>
            <span>{option.hint}</span>
          </button>
        ))}
      </div>
      <div className="uiAppearancePreview" aria-hidden="true">
        <div className="uiAppearancePreviewPanel">
          <span className="uiAppearancePreviewTitle">💬 预览</span>
          <span className="uiAppearancePreviewText">宝宝：今天学会了做表格！</span>
        </div>
      </div>
      <button type="button" className="parentTextLink" onClick={() => update(DEFAULT_UI_SETTINGS)}>
        全部恢复默认
      </button>
    </section>
  );
}
