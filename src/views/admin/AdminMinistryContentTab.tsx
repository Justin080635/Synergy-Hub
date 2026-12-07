import React, { useEffect, useState } from 'react';
import { BookHeart, Save } from 'lucide-react';
import { Button, Card, UnitBadge } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { CANONICAL_UNIT_SLUGS, getUnitName } from '../../domain/permissions';
import type { MinistryContent, UnitSlug } from '../../types/synergy';

type EditableMinistryContent = Omit<MinistryContent, 'id' | 'updatedBy' | 'updatedAt'>;

export function AdminMinistryContentTab() {
  const { ministryContent, units, saveMinistryContent } = useAuth();
  const [draft, setDraft] = useState<EditableMinistryContent>({
    welcomeMessage: ministryContent.welcomeMessage,
    visionTitle: ministryContent.visionTitle,
    visionBody: ministryContent.visionBody,
    missionTitle: ministryContent.missionTitle,
    missionBody: ministryContent.missionBody,
    unitCopy: {
      console: { ...ministryContent.unitCopy.console },
      'maintenance-electrical': { ...ministryContent.unitCopy['maintenance-electrical'] },
      'audio-editing': { ...ministryContent.unitCopy['audio-editing'] },
      'quality-control': { ...ministryContent.unitCopy['quality-control'] },
    },
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({
      welcomeMessage: ministryContent.welcomeMessage,
      visionTitle: ministryContent.visionTitle,
      visionBody: ministryContent.visionBody,
      missionTitle: ministryContent.missionTitle,
      missionBody: ministryContent.missionBody,
      unitCopy: {
        console: { ...ministryContent.unitCopy.console },
        'maintenance-electrical': { ...ministryContent.unitCopy['maintenance-electrical'] },
        'audio-editing': { ...ministryContent.unitCopy['audio-editing'] },
        'quality-control': { ...ministryContent.unitCopy['quality-control'] },
      },
    });
  }, [ministryContent]);

  const updateUnitCopy = (
    slug: UnitSlug,
    field: 'summary' | 'details',
    value: string,
  ) => {
    setDraft((prev) => ({
      ...prev,
      unitCopy: {
        ...prev.unitCopy,
        [slug]: {
          ...prev.unitCopy[slug],
          [field]: value,
        },
      },
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveMinistryContent(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-extrabold text-[#0A0A0A]">
            Onboarding &amp; ministry info
          </h3>
          <p className="text-xs text-[#5C5C5C] mt-0.5">
            Edit the welcome message, vision, mission, and unit introductions shown to new volunteers during onboarding.
          </p>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={saving}
          loadingLabel="Saving..."
          leftIcon={<Save className="w-4 h-4" aria-hidden="true" />}
        >
          Save ministry info
        </Button>
      </div>

      {/* Welcome, Vision & Mission */}
      <Card padding="md" className="space-y-5">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
            <BookHeart className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <h4 className="text-base font-extrabold text-[#0A0A0A]">
              Welcome, vision &amp; mission
            </h4>
            <p className="text-xs text-[#5C5C5C]">
              Steps 1 to 3 of the member onboarding carousel
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="ministry-welcome-note"
              className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
            >
              Welcome message
            </label>
            <textarea
              id="ministry-welcome-note"
              rows={2}
              required
              maxLength={400}
              value={draft.welcomeMessage}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, welcomeMessage: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="ministry-vision-title"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Vision heading
                </label>
                <input
                  id="ministry-vision-title"
                  type="text"
                  required
                  maxLength={80}
                  value={draft.visionTitle}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, visionTitle: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div>
                <label
                  htmlFor="ministry-vision-body"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Vision statement
                </label>
                <textarea
                  id="ministry-vision-body"
                  rows={4}
                  required
                  maxLength={800}
                  value={draft.visionBody}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, visionBody: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="ministry-mission-title"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Mission heading
                </label>
                <input
                  id="ministry-mission-title"
                  type="text"
                  required
                  maxLength={80}
                  value={draft.missionTitle}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, missionTitle: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div>
                <label
                  htmlFor="ministry-mission-body"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Mission statement
                </label>
                <textarea
                  id="ministry-mission-body"
                  rows={4}
                  required
                  maxLength={800}
                  value={draft.missionBody}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, missionBody: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Four Unit Introductions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {CANONICAL_UNIT_SLUGS.map((slug) => {
          const unitName = getUnitName(slug, units);
          const copy = draft.unitCopy[slug];
          return (
            <Card key={slug} padding="md" className="space-y-3.5">
              <UnitBadge unitId={slug} label={unitName} size="sm" />
              <div>
                <label
                  htmlFor={`unit-summary-${slug}`}
                  className="block text-xs font-bold text-[#0A0A0A] mb-1"
                >
                  Short summary (1–2 lines)
                </label>
                <textarea
                  id={`unit-summary-${slug}`}
                  rows={2}
                  required
                  maxLength={240}
                  value={copy.summary}
                  onChange={(e) => updateUnitCopy(slug, 'summary', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div>
                <label
                  htmlFor={`unit-details-${slug}`}
                  className="block text-xs font-bold text-[#0A0A0A] mb-1"
                >
                  Expanded details (shown on tap)
                </label>
                <textarea
                  id={`unit-details-${slug}`}
                  rows={3}
                  required
                  maxLength={500}
                  value={copy.details}
                  onChange={(e) => updateUnitCopy(slug, 'details', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </Card>
          );
        })}
      </div>
    </form>
  );
}
