'use client';

import { useEffect, useMemo, useState } from 'react';

import {
  type ClassroomSunlightConfig,
  type ClassroomSunlightMode,
  DEFAULT_SUNLIGHT_CONFIG,
  describeAzimuthDirection,
  formatHourLabel,
  loadSunlightConfig,
  msUntilNextHour,
  resolveClassroomLighting,
  saveSunlightConfig,
  SUNLIGHT_BOUNDS,
  SUNLIGHT_CHANGE_EVENT,
  SUNLIGHT_PRESETS,
  SUNLIGHT_STORAGE_KEY,
} from '@/lib/classroom-3d-sunlight';
import ClassroomSkinPicker from './ClassroomSkinPicker';
import ClassroomUiAppearanceControls from './ClassroomUiAppearanceControls';

interface ClassroomSunlightControlsProps {
  variant?: 'full' | 'compact' | 'drawer';
  embeddedInClassroom?: boolean;
  /** 教室里的「界面设置」抽屉：2D 视图不显示阳光部分 */
  showSunlight?: boolean;
  onClose?: () => void;
}

export default function ClassroomSunlightControls({
  variant = 'full',
  embeddedInClassroom = false,
  showSunlight = true,
  onClose,
}: ClassroomSunlightControlsProps) {
  const [config, setConfig] = useState<ClassroomSunlightConfig>(
    DEFAULT_SUNLIGHT_CONFIG,
  );
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from localStorage and stay synced across tabs & same-tab controls
  useEffect(() => {
    setConfig(loadSunlightConfig());
    setNowDate(new Date());
    setHydrated(true);

    const onCustomChange = (event: Event) => {
      const detail = (event as CustomEvent<ClassroomSunlightConfig>).detail;
      if (detail) setConfig(detail);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SUNLIGHT_STORAGE_KEY) {
        setConfig(loadSunlightConfig());
      }
    };
    window.addEventListener(SUNLIGHT_CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SUNLIGHT_CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Hourly clock tick for auto mode (updates on every computer clock hour)
  useEffect(() => {
    if (config.mode !== 'auto') return;
    let timerId = 0;
    const scheduleNext = () => {
      const delay = msUntilNextHour(new Date());
      timerId = window.setTimeout(() => {
        setNowDate(new Date());
        scheduleNext();
      }, delay);
    };
    scheduleNext();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowDate(new Date());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [config.mode]);

  const resolved = useMemo(
    () => resolveClassroomLighting(config, nowDate),
    [config, nowDate],
  );

  const updateConfig = (patch: Partial<ClassroomSunlightConfig>) => {
    const next = saveSunlightConfig({ ...config, ...patch });
    setConfig(next);
  };

  const handleModeChange = (mode: ClassroomSunlightMode) => {
    setNowDate(new Date());
    updateConfig({ mode });
  };

  const isPresetActive = (preset: {
    intensity: number;
    azimuthDeg: number;
    elevationDeg: number;
  }) =>
    Math.abs(config.intensity - preset.intensity) < 0.001 &&
    config.azimuthDeg === preset.azimuthDeg &&
    config.elevationDeg === preset.elevationDeg;

  // Compass preview math (SVG 128x128: +X right window = right, +Z front = bottom)
  const azRad = (resolved.effectiveAzimuthDeg * Math.PI) / 180;
  const orbitR = 44 - ((resolved.effectiveElevationDeg - 12) / 66) * 16;
  const sunSvgX = 64 + Math.cos(azRad) * orbitR;
  const sunSvgY = 64 + Math.sin(azRad) * orbitR;
  const sunDotR = 5.5 + (resolved.effectiveIntensity / SUNLIGHT_BOUNDS.intensityMax) * 4.5;
  const nextHourLabel = formatHourLabel((resolved.hourBucket + 1) % 24);

  if (variant === 'compact') {
    return (
      <div className="sunlightPopover" role="dialog" aria-label="3D 教室阳光设置">
        <div className="sunlightPopoverHeader">
          <div>
            <strong>3D 教室阳光</strong>
            <span>
              {resolved.mode === 'auto'
                ? `${formatHourLabel(resolved.hourBucket)} · ${resolved.periodLabel}`
                : resolved.periodLabel}
            </span>
          </div>
          {onClose ? (
            <button
              type="button"
              className="sunlightPopoverClose"
              onClick={onClose}
              aria-label="关闭阳光设置"
            >
              ✕
            </button>
          ) : null}
        </div>

        <div className="sunlightModeSwitch" role="radiogroup" aria-label="阳光模式">
          <button
            type="button"
            role="radio"
            aria-checked={config.mode === 'auto'}
            className={config.mode === 'auto' ? 'isSelected' : ''}
            onClick={() => handleModeChange('auto')}
          >
            自动（按时间每小时）
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={config.mode === 'custom'}
            className={config.mode === 'custom' ? 'isSelected' : ''}
            onClick={() => handleModeChange('custom')}
          >
            自定义
          </button>
        </div>

        {config.mode === 'auto' ? (
          <div className="sunlightAutoSummary">
            <p>
              当前整点 <strong>{formatHourLabel(resolved.hourBucket)}</strong>（{resolved.periodLabel}），下次更新{' '}
              <strong>{nextHourLabel}</strong>
            </p>
            <div className="sunlightReadoutChips">
              <span>强度 {resolved.effectiveIntensity.toFixed(2)}</span>
              <span>
                {resolved.effectiveAzimuthDeg}° · {resolved.directionLabel}
              </span>
              <span>高度 {resolved.effectiveElevationDeg}°</span>
            </div>
          </div>
        ) : (
          <div className="sunlightSliders">
            <label className="sunlightSliderField">
              <span>
                阳光强弱
                <strong>{config.intensity.toFixed(2)}</strong>
              </span>
              <input
                type="range"
                min={SUNLIGHT_BOUNDS.intensityMin}
                max={SUNLIGHT_BOUNDS.intensityMax}
                step={SUNLIGHT_BOUNDS.intensityStep}
                value={config.intensity}
                onChange={(event) =>
                  updateConfig({ intensity: Number(event.target.value) })
                }
              />
            </label>

            <label className="sunlightSliderField">
              <span>
                水平方向
                <strong>
                  {config.azimuthDeg}° · {describeAzimuthDirection(config.azimuthDeg)}
                </strong>
              </span>
              <input
                type="range"
                min={SUNLIGHT_BOUNDS.azimuthMin}
                max={SUNLIGHT_BOUNDS.azimuthMax}
                step={SUNLIGHT_BOUNDS.azimuthStep}
                value={config.azimuthDeg}
                onChange={(event) =>
                  updateConfig({ azimuthDeg: Number(event.target.value) })
                }
              />
            </label>

            <label className="sunlightSliderField">
              <span>
                太阳高度角
                <strong>{config.elevationDeg}°</strong>
              </span>
              <input
                type="range"
                min={SUNLIGHT_BOUNDS.elevationMin}
                max={SUNLIGHT_BOUNDS.elevationMax}
                step={SUNLIGHT_BOUNDS.elevationStep}
                value={config.elevationDeg}
                onChange={(event) =>
                  updateConfig({ elevationDeg: Number(event.target.value) })
                }
              />
            </label>

            <div className="sunlightPresets">
              {SUNLIGHT_PRESETS.map((preset) => {
                const active = isPresetActive(preset);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    className={active ? 'isSelected' : undefined}
                    onClick={() =>
                      updateConfig({
                        mode: 'custom',
                        intensity: preset.intensity,
                        azimuthDeg: preset.azimuthDeg,
                        elevationDeg: preset.elevationDeg,
                      })
                    }
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="sunlightPopoverFooter">
          <a href="/family#classroom-sunlight">在家庭页管理设置 →</a>
        </div>
      </div>
    );
  }

  const isDrawer = variant === 'drawer';
  return (
    <section
      className={
        isDrawer
          ? 'sunlightDrawerPanel'
          : `familySection familySunlightSection${embeddedInClassroom ? ' isClassroomInline' : ''}`
      }
      id={isDrawer ? 'classroom-sunlight-panel' : 'classroom-sunlight'}
      role={isDrawer ? 'dialog' : undefined}
      aria-labelledby="classroom-sunlight-title"
    >
      <div className="familySectionHeading">
        <div>
          <p className="eyebrow">{isDrawer ? 'Interface Settings' : '3D Classroom Lighting'}</p>
          <h2 id="classroom-sunlight-title">{isDrawer ? '界面设置' : '3D 教室阳光设置'}</h2>
        </div>
        {isDrawer ? (
          <div className="sunlightDrawerActions">
            <a className="sunlightDrawerLink" href="/family#classroom-sunlight">
              家庭页设置
            </a>
            {onClose ? (
              <button
                type="button"
                className="sunlightPopoverClose"
                onClick={onClose}
                aria-label="关闭界面设置面板"
              >
                ✕
              </button>
            ) : null}
          </div>
        ) : embeddedInClassroom ? (
          <a className="parentSecondaryAction" href="/family#classroom-sunlight">
            在家庭页管理全部设置
          </a>
        ) : (
          <a className="parentSecondaryAction" href="/?view=3d">
            前往 3D 教室查看效果
          </a>
        )}
      </div>

      {isDrawer ? <ClassroomUiAppearanceControls /> : null}
      {isDrawer ? (
        <h3 className="uiSettingsSectionTitle">☀ 3D 教室阳光</h3>
      ) : null}
      {isDrawer && !showSunlight ? (
        <p className="uiAppearanceHint">切换到 3D 教室后，可以在这里调窗外的阳光和灯光。</p>
      ) : (
      <div className="familySunlightCard" data-hydrated={hydrated ? 'true' : 'false'}>
        <div className="familySunlightVisual">
          <svg
            viewBox="0 0 128 128"
            className="sunlightCompassSvg"
            role="img"
            aria-label={`当前光照方向 ${resolved.effectiveAzimuthDeg} 度，高度角 ${resolved.effectiveElevationDeg} 度`}
          >
            <circle cx="64" cy="64" r="54" fill="#f4f8fc" stroke="#d5e4f0" strokeWidth="1.5" />
            <circle cx="64" cy="64" r="36" fill="none" stroke="#ddeaf5" strokeDasharray="3 3" />
            {/* Classroom floor footprint */}
            <rect
              x="44"
              y="52"
              width="40"
              height="24"
              rx="4"
              fill="#f3cf90"
              stroke="#c78e4d"
              strokeWidth="1.5"
            />
            {/* Right picture window indicator */}
            <line x1="84" y1="56" x2="84" y2="72" stroke="#3aa4e6" strokeWidth="3" strokeLinecap="round" />
            {/* Ray from sun to classroom center */}
            <line
              x1={sunSvgX}
              y1={sunSvgY}
              x2="64"
              y2="64"
              stroke={resolved.effectiveIntensity <= 0.65 ? '#7aa4de' : '#f2b144'}
              strokeWidth="2"
              strokeDasharray="3 3"
              opacity="0.85"
            />
            {/* Sun / moon orb */}
            <circle
              cx={sunSvgX}
              cy={sunSvgY}
              r={sunDotR + 4}
              fill={resolved.effectiveIntensity <= 0.65 ? 'rgba(130, 176, 236, 0.25)' : 'rgba(255, 206, 102, 0.35)'}
            />
            <circle
              cx={sunSvgX}
              cy={sunSvgY}
              r={sunDotR}
              fill={resolved.effectiveIntensity <= 0.65 ? '#8ab8f2' : '#f6b83b'}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <text x="64" y="18" textAnchor="middle" fontSize="9" fill="#5e7690">后门墙</text>
            <text x="64" y="117" textAnchor="middle" fontSize="9" fill="#5e7690">前墙</text>
            <text x="15" y="67" textAnchor="middle" fontSize="9" fill="#5e7690">左</text>
            <text x="112" y="67" textAnchor="middle" fontSize="9" fill="#2c7ec4" fontWeight="700">右窗</text>
          </svg>

          <div className="familySunlightMeta">
            <span className="sunlightStatusBadge">
              {resolved.mode === 'auto' ? '自动 · 每小时同步' : '自定义模式'}
            </span>
            <strong>{resolved.periodLabel}</strong>
            <p>
              强度 {resolved.effectiveIntensity.toFixed(2)} · {resolved.effectiveAzimuthDeg}°（{resolved.directionLabel}）· 高度 {resolved.effectiveElevationDeg}° · 室内灯{resolved.indoorLightsActive ? '开' : '关'}
            </p>
          </div>
        </div>

        <div className="familySunlightForm">
          <div className="sunlightModeSwitch" role="radiogroup" aria-label="阳光计算模式">
            <button
              type="button"
              role="radio"
              aria-checked={config.mode === 'auto'}
              className={config.mode === 'auto' ? 'isSelected' : ''}
              onClick={() => handleModeChange('auto')}
            >
              自动模式（按电脑时间 · 1 小时更新）
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={config.mode === 'custom'}
              className={config.mode === 'custom' ? 'isSelected' : ''}
              onClick={() => handleModeChange('custom')}
            >
              自定义模式（手动设定强弱与方向）
            </button>
          </div>

          {config.mode === 'auto' ? (
            <div className="sunlightAutoPanel">
              <p>
                当前已按你的电脑本地时间 <strong>{formatHourLabel(resolved.hourBucket)}</strong> 自动计算阳光强弱、方向与室内暖灯氛围；系统将在整点{' '}
                <strong>{nextHourLabel}</strong> 自动更新下一次光照状态。
              </p>
              <dl className="sunlightAutoStats">
                <div>
                  <dt>当前时段</dt>
                  <dd>{resolved.periodLabel}</dd>
                </div>
                <div>
                  <dt>阳光强度</dt>
                  <dd>{resolved.effectiveIntensity.toFixed(2)} / {SUNLIGHT_BOUNDS.intensityMax.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>水平方向</dt>
                  <dd>
                    {resolved.effectiveAzimuthDeg}° · {resolved.directionLabel}
                  </dd>
                </div>
                <div>
                  <dt>太阳高度角</dt>
                  <dd>{resolved.effectiveElevationDeg}°</dd>
                </div>
                <div>
                  <dt>室内灯光</dt>
                  <dd>
                    {resolved.indoorLightsActive
                      ? '自动开启（17:00–07:59）'
                      : '自动关闭（日间晴光）'}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="sunlightCustomPanel">
              <div className="sunlightSliders">
                <label className="sunlightSliderField">
                  <span>
                    阳光强弱（范围 {SUNLIGHT_BOUNDS.intensityMin.toFixed(2)} – {SUNLIGHT_BOUNDS.intensityMax.toFixed(2)}）
                    <strong>{config.intensity.toFixed(2)}</strong>
                  </span>
                  <input
                    type="range"
                    min={SUNLIGHT_BOUNDS.intensityMin}
                    max={SUNLIGHT_BOUNDS.intensityMax}
                    step={SUNLIGHT_BOUNDS.intensityStep}
                    value={config.intensity}
                    onChange={(event) =>
                      updateConfig({ intensity: Number(event.target.value) })
                    }
                  />
                </label>

                <label className="sunlightSliderField">
                  <span>
                    光照水平方向（0° 右侧大窗 · 90° 前侧 · 180° 左墙 · 270° 后门墙）
                    <strong>
                      {config.azimuthDeg}° · {describeAzimuthDirection(config.azimuthDeg)}
                    </strong>
                  </span>
                  <input
                    type="range"
                    min={SUNLIGHT_BOUNDS.azimuthMin}
                    max={SUNLIGHT_BOUNDS.azimuthMax}
                    step={SUNLIGHT_BOUNDS.azimuthStep}
                    value={config.azimuthDeg}
                    onChange={(event) =>
                      updateConfig({ azimuthDeg: Number(event.target.value) })
                    }
                  />
                </label>

                <label className="sunlightSliderField">
                  <span>
                    太阳高度角（{SUNLIGHT_BOUNDS.elevationMin}° 低角长斜影 – {SUNLIGHT_BOUNDS.elevationMax}° 正午高光）
                    <strong>{config.elevationDeg}°</strong>
                  </span>
                  <input
                    type="range"
                    min={SUNLIGHT_BOUNDS.elevationMin}
                    max={SUNLIGHT_BOUNDS.elevationMax}
                    step={SUNLIGHT_BOUNDS.elevationStep}
                    value={config.elevationDeg}
                    onChange={(event) =>
                      updateConfig({ elevationDeg: Number(event.target.value) })
                    }
                  />
                </label>
              </div>

              <div className="sunlightLampRow">
                <span>室内暖光灯（落地灯 · 壁灯 · 吊灯）</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.indoorLightsOn}
                  className={`sunlightLampToggle${config.indoorLightsOn ? ' isOn' : ''}`}
                  onClick={() =>
                    updateConfig({
                      mode: 'custom',
                      indoorLightsOn: !config.indoorLightsOn,
                    })
                  }
                >
                  {config.indoorLightsOn ? '💡 已开灯（点击关灯）' : '○ 已关灯（点击开灯）'}
                </button>
              </div>

              <div className="sunlightPresetRow">
                <span>快捷场景：</span>
                <div className="sunlightPresets">
                  {SUNLIGHT_PRESETS.map((preset) => {
                    const active = isPresetActive(preset);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        className={active ? 'isSelected' : undefined}
                        onClick={() =>
                          updateConfig({
                            mode: 'custom',
                            intensity: preset.intensity,
                            azimuthDeg: preset.azimuthDeg,
                            elevationDeg: preset.elevationDeg,
                            ...(preset.id === 'night' ? { indoorLightsOn: true } : {}),
                          })
                        }
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig({
                        mode: 'custom',
                        intensity: DEFAULT_SUNLIGHT_CONFIG.intensity,
                        azimuthDeg: DEFAULT_SUNLIGHT_CONFIG.azimuthDeg,
                        elevationDeg: DEFAULT_SUNLIGHT_CONFIG.elevationDeg,
                        indoorLightsOn: DEFAULT_SUNLIGHT_CONFIG.indoorLightsOn,
                      })
                    }
                  >
                    重置默认
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="sunlightSkinRow">
            <ClassroomSkinPicker showDescription />
          </div>

          <p className="sunlightSyncHint">
            {isDrawer || embeddedInClassroom
              ? '调整滑块或切换场景时，3D 教室会实时更新窗光与阴影，并自动同步到家庭页配置。教室皮肤由老师统一设置。'
              : '阳光设置保存在当前浏览器并实时同步到已打开的 3D 教室页面（在首页左上角也可随时打开面板实时调整）。教室皮肤由老师统一设置。'}
          </p>
        </div>
      </div>
      )}
    </section>
  );
}
