import React, { useEffect, useState } from 'react';
import { Check, Palette, Star } from 'lucide-react';
import { ModalDialog } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  buildVisualsFromSolid,
  CALENDAR_COLOR_PALETTE,
} from '../../lib/calendarEngine';
import { FIELD_LIMITS, generateRecordId, sanitizeHexColor } from '../../lib/validation';
import type { CalendarColor, CalendarColorStyle, UserCalendar } from '../../types/study';

interface CalendarManagerModalProps {
  open: boolean;
  initialCalendar: UserCalendar | null;
  onClose: () => void;
}

const COLOR_KEYS = Object.keys(CALENDAR_COLOR_PALETTE) as CalendarColor[];

export const CalendarManagerModal: React.FC<CalendarManagerModalProps> = ({
  open,
  initialCalendar,
  onClose,
}) => {
  const { workspace, saveCalendar, setDefaultCalendar, notify } = useWorkspace();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<CalendarColor>('amber');
  const [customColor, setCustomColor] = useState('');
  const [customHexDraft, setCustomHexDraft] = useState('#E8B45D');
  const [colorStyle, setColorStyle] = useState<CalendarColorStyle>('tinted');
  const [isDefault, setIsDefault] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialCalendar) {
      setName(initialCalendar.name);
      setDescription(initialCalendar.description);
      setColor(initialCalendar.color);
      const cleanCustom = sanitizeHexColor(initialCalendar.customColor);
      setCustomColor(cleanCustom);
      setCustomHexDraft(cleanCustom || CALENDAR_COLOR_PALETTE[initialCalendar.color].solid);
      setColorStyle(initialCalendar.colorStyle === 'bold' ? 'bold' : 'tinted');
      setIsDefault(initialCalendar.isDefault);
    } else {
      setName('');
      setDescription('');
      setColor('amber');
      setCustomColor('');
      setCustomHexDraft(CALENDAR_COLOR_PALETTE.amber.solid);
      setColorStyle('tinted');
      setIsDefault(workspace.calendars.length === 0);
    }
  }, [open, initialCalendar, workspace.calendars.length]);

  const activeSolidHex = sanitizeHexColor(customColor) || CALENDAR_COLOR_PALETTE[color].solid;
  const previewVisuals = buildVisualsFromSolid(activeSolidHex, colorStyle);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Calendar name is required.');
      return;
    }

    const cleanCustom = sanitizeHexColor(customColor);
    if (customColor && !cleanCustom) {
      setError('Custom color must be a valid 6-digit hex color (e.g. #3B82F6).');
      return;
    }

    const record: UserCalendar = {
      id: initialCalendar ? initialCalendar.id : generateRecordId('cal'),
      ownerId: initialCalendar?.ownerId || '',
      name: cleanName.slice(0, FIELD_LIMITS.calendarName),
      description: description.trim().slice(0, FIELD_LIMITS.calendarDescription),
      color,
      customColor: cleanCustom,
      colorStyle,
      visible: initialCalendar ? initialCalendar.visible : true,
      isDefault: initialCalendar ? initialCalendar.isDefault : isDefault,
    };

    setSaving(true);
    try {
      await saveCalendar(record, !initialCalendar);
      if (isDefault && (!initialCalendar || !initialCalendar.isDefault)) {
        await setDefaultCalendar(record.id);
      }
      notify('success', initialCalendar ? 'Calendar updated.' : 'Calendar created.');
      onClose();
    } catch {
      // handled in context
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={initialCalendar ? 'Edit Calendar' : 'Create Calendar'}
      subtitle="Organize classes, study blocks, exams, and personal commitments into toggleable calendars"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label
            htmlFor="cal-name"
            className="block text-xs font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Calendar Name *
          </label>
          <input
            id="cal-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Lab & Research"
            className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div>
          <span
            className="block text-xs font-medium mb-2"
            style={{ color: 'var(--text-secondary)' }}
          >
            Calendar Color
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {COLOR_KEYS.map((key) => {
              const palette = CALENDAR_COLOR_PALETTE[key];
              const selected = !customColor && color === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setColor(key);
                    setCustomColor('');
                    setCustomHexDraft(palette.solid);
                  }}
                  className="min-h-[38px] px-2.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: selected ? palette.soft : 'var(--bg-elevated)',
                    borderColor: selected ? palette.solid : 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: palette.solid }}
                  >
                    {selected ? <Check className="w-2 h-2 text-[#111110]" /> : null}
                  </span>
                  <span className="whitespace-nowrap">{palette.label}</span>
                </button>
              );
            })}
          </div>

          {/* Custom Hex Color Picker */}
          <div
            className="mt-2.5 rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: customColor ? activeSolidHex : 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2">
              <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <label
                htmlFor="cal-custom-color-picker"
                className="text-xs font-medium cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Custom color
              </label>
            </div>

            <div className="flex items-center gap-2">
              <input
                id="cal-custom-color-picker"
                type="color"
                aria-label="Pick custom calendar color"
                value={sanitizeHexColor(customHexDraft) || activeSolidHex}
                onChange={(e) => {
                  const next = e.target.value.toUpperCase();
                  setCustomHexDraft(next);
                  setCustomColor(next);
                }}
                className="w-8 h-8 rounded-lg border cursor-pointer p-0.5 bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <input
                id="cal-custom-color-hex"
                type="text"
                aria-label="Custom color hex code"
                value={customHexDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCustomHexDraft(raw);
                  const clean = sanitizeHexColor(raw);
                  if (clean) {
                    setCustomColor(clean);
                  }
                }}
                maxLength={7}
                placeholder="#3B82F6"
                className="w-24 min-h-[34px] px-2.5 rounded-lg border text-xs font-mono uppercase"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              {customColor ? (
                <button
                  type="button"
                  onClick={() => {
                    setCustomColor('');
                    setCustomHexDraft(CALENDAR_COLOR_PALETTE[color].solid);
                  }}
                  className="px-2 py-1 rounded-lg border text-[11px] cursor-pointer"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Tinted vs Bold Style Toggle + Live Preview */}
        <div className="space-y-2">
          <span
            className="block text-xs font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            Event Appearance
          </span>
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            {(['tinted', 'bold'] as CalendarColorStyle[]).map((styleOption) => {
              const active = colorStyle === styleOption;
              return (
                <button
                  key={styleOption}
                  type="button"
                  onClick={() => setColorStyle(styleOption)}
                  aria-pressed={active}
                  className="min-h-[36px] rounded-lg text-xs font-medium cursor-pointer transition-colors capitalize"
                  style={{
                    backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                    color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {styleOption === 'tinted' ? 'Tinted (Soft)' : 'Bold (Solid)'}
                </button>
              );
            })}
          </div>

          <div
            className="rounded-lg border-l-[3px] border px-3 py-2 transition-colors"
            style={{
              backgroundColor: previewVisuals.background,
              borderColor: previewVisuals.border,
              color: previewVisuals.text,
            }}
          >
            <div className="text-xs font-semibold truncate">
              {name.trim() || 'Sample Study Block'}
            </div>
            <div
              className="text-[10px] font-mono tabular-nums"
              style={{ color: previewVisuals.subtext }}
            >
              10:00 – 11:30 · {colorStyle === 'bold' ? 'Bold fill' : 'Tinted fill'}
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="cal-desc"
            className="block text-xs font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Description (Optional)
          </label>
          <textarea
            id="cal-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What events belong on this calendar?"
            className="w-full px-3.5 py-2 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <label
          className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
          />
          <Star className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
          <span>Use as default calendar for new events</span>
        </label>

        {error ? (
          <div
            role="alert"
            className="text-xs rounded-xl p-3 border"
            style={{
              backgroundColor: 'var(--status-danger-soft)',
              borderColor: 'var(--status-danger)',
              color: 'var(--status-danger)',
            }}
          >
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            {saving ? 'Saving...' : initialCalendar ? 'Save Changes' : 'Create Calendar'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};
