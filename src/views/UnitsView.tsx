import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Clock, Database, MapPin, Pencil, Users } from 'lucide-react';
import { Avatar, Button, Card, EmptyState, UnitBadge, UnitEmptyIllustration } from '../components/ui';
import { ROLE_LABELS, isLeadershipRole } from '../domain/permissions';
import { getUnitTheme } from '../domain/unitThemes';
import { useAuth } from '../context/AuthContext';
import type { UnitSlug } from '../types/synergy';

export function UnitsView() {
  const {
    profile,
    units,
    unitsInitializedInDb,
    directory,
    initializeUnitsInFirestore,
    updateUnitDetails,
  } = useAuth();

  const [selectedSlug, setSelectedSlug] = useState<UnitSlug>(
    profile?.unitId ? profile.unitId : 'console',
  );
  const [editing, setEditing] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [setupMinutesDraft, setSetupMinutesDraft] = useState('90');
  const [venueDraft, setVenueDraft] = useState('');
  const [leadUserIdDraft, setLeadUserIdDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [initializing, setInitializing] = useState(false);

  const selectedUnit = units.find((u) => u.id === selectedSlug) ?? units[0];

  useEffect(() => {
    if (!selectedUnit) return;
    setDescriptionDraft(selectedUnit.description);
    setSetupMinutesDraft(String(selectedUnit.standardSetupMinutesBefore));
    setVenueDraft(selectedUnit.packingVenueDefault);
    setLeadUserIdDraft(selectedUnit.leadUserId);
    setEditing(false);
  }, [selectedUnit]);

  if (!profile || !selectedUnit) return null;

  const isAdminOrHod = profile.role === 'admin' || profile.role === 'hod';
  const canEditSelectedUnit =
    isAdminOrHod || (profile.role === 'unit_head' && profile.unitId === selectedUnit.id);

  const unitMembers = directory.filter((member) => member.unitId === selectedUnit.id);

  const handleInitAll = async () => {
    setInitializing(true);
    try {
      await initializeUnitsInFirestore();
    } finally {
      setInitializing(false);
    }
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedMinutes = Number(setupMinutesDraft);
    if (!Number.isFinite(parsedMinutes) || parsedMinutes < 0 || parsedMinutes > 480) {
      return;
    }
    const leadUser = directory.find((m) => m.uid === leadUserIdDraft);
    setSaving(true);
    try {
      await updateUnitDetails(selectedUnit.id, {
        description: descriptionDraft,
        standardSetupMinutesBefore: parsedMinutes,
        packingVenueDefault: venueDraft,
        ...(isAdminOrHod
          ? {
              leadUserId: leadUserIdDraft,
              leadName: leadUser ? leadUser.displayName : 'Unassigned',
            }
          : {}),
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            Ministry units
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            The four Technical Team units, their standard setup lead times, and who serves
            in each.
          </p>
        </div>

        {isAdminOrHod && !unitsInitializedInDb && (
          <Button
            variant="primary"
            loading={initializing}
            loadingLabel="Saving units..."
            onClick={handleInitAll}
            leftIcon={<Database className="w-4 h-4" aria-hidden="true" />}
          >
            Save units to Firestore
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card
          padding="none"
          role="tablist"
          aria-label="Ministry units"
          className="lg:col-span-5 divide-y divide-[#0A0A0A]/[0.06] overflow-hidden"
        >
          {units.map((unit) => {
            const isSelected = unit.id === selectedUnit.id;
            const canSeeUnitCount =
              isLeadershipRole(profile.role) || profile.unitId === unit.id;
            const count = directory.filter((m) => m.unitId === unit.id).length;
            return (
              <button
                key={unit.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedSlug(unit.id)}
                className={`w-full px-5 py-4 text-left transition-colors min-h-[82px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0A0A0A] ${
                  isSelected ? 'bg-[#FFF4CC]/65' : 'hover:bg-[#FAFAF7]'
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <UnitBadge unitId={unit.id} label={unit.name} size="sm" />
                  <span className="text-xs font-mono tabular-nums font-bold text-[#0A0A0A] shrink-0">
                    -{unit.standardSetupMinutesBefore} min
                  </span>
                </span>
                <span className="block text-xs text-[#5C5C5C] mt-2 line-clamp-2 leading-relaxed">
                  {unit.description}
                </span>
                <span className="block text-xs text-[#5C5C5C] mt-2">
                  Lead:{' '}
                  <span className="text-[#0A0A0A] font-semibold">{unit.leadName}</span>
                  {canSeeUnitCount && (
                    <>
                      {' '}
                      ·{' '}
                      <span className="font-mono tabular-nums">
                        {count} {count === 1 ? 'member' : 'members'}
                      </span>
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </Card>

        <Card
          padding="md"
          aria-label={`${selectedUnit.name} details`}
          className="lg:col-span-7 space-y-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <UnitEmptyIllustration
                unitId={selectedUnit.id}
                className="w-14 h-14 shrink-0"
              />
              <div className="space-y-1 min-w-0">
                <UnitBadge unitId={selectedUnit.id} label={selectedUnit.name} />
                <h3 className="text-xl font-extrabold text-[#0A0A0A] truncate">
                  {selectedUnit.name}
                </h3>
                {getUnitTheme(selectedUnit.id) && (
                  <p className="text-xs font-bold text-[#5C5C5C]">
                    {getUnitTheme(selectedUnit.id)?.heroLine}
                  </p>
                )}
              </div>
            </div>

            {canEditSelectedUnit && !editing && (
              <Button
                variant="outlined"
                size="sm"
                onClick={() => setEditing(true)}
                leftIcon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Edit unit
              </Button>
            )}
          </div>

          {editing ? (
            <form
              onSubmit={handleSaveUnit}
              className="space-y-4 pt-3 border-t border-[#0A0A0A]/[0.06]"
            >
              <div>
                <label
                  htmlFor="unit-description"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  What this unit handles
                </label>
                <textarea
                  id="unit-description"
                  required
                  minLength={4}
                  maxLength={400}
                  rows={3}
                  value={descriptionDraft}
                  onChange={(e) => setDescriptionDraft(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="unit-setup-minutes"
                    className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                  >
                    When to set up (minutes before)
                  </label>
                  <input
                    id="unit-setup-minutes"
                    type="number"
                    required
                    min={0}
                    max={480}
                    value={setupMinutesDraft}
                    onChange={(e) => setSetupMinutesDraft(e.target.value)}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 text-sm font-mono tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="unit-packing-venue"
                    className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                  >
                    Default packing venue
                  </label>
                  <input
                    id="unit-packing-venue"
                    type="text"
                    required
                    maxLength={140}
                    value={venueDraft}
                    onChange={(e) => setVenueDraft(e.target.value)}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              {isAdminOrHod && (
                <div>
                  <label
                    htmlFor="unit-lead-select"
                    className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                  >
                    Unit Head
                  </label>
                  <select
                    id="unit-lead-select"
                    value={leadUserIdDraft}
                    onChange={(e) => setLeadUserIdDraft(e.target.value)}
                    className="w-full min-h-[44px] pl-4 pr-9 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  >
                    <option value="">Unassigned</option>
                    {directory.map((member) => (
                      <option key={member.uid} value={member.uid}>
                        {member.displayName} ({ROLE_LABELS[member.role]})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="sticky bottom-[84px] sm:static glass-surface sm:bg-transparent sm:backdrop-blur-none sm:border-0 sm:shadow-none -mx-2 px-3 py-3 sm:mx-0 sm:p-0 sm:pt-3 sm:border-t sm:border-[#0A0A0A]/[0.06] rounded-full sm:rounded-none flex items-center justify-end gap-2.5">
                <Button variant="outlined" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={saving}
                  loadingLabel="Saving..."
                >
                  Save unit
                </Button>
              </div>
            </form>
          ) : (
            <>
              <p className="text-sm text-[#5C5C5C] leading-relaxed">
                {selectedUnit.description}
              </p>

              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-[#FAFAF7]">
                <div>
                  <dt className="text-xs font-semibold text-[#5C5C5C] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
                    <span>Unit Head</span>
                  </dt>
                  <dd className="text-sm font-extrabold text-[#0A0A0A] mt-1">
                    {selectedUnit.leadName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#5C5C5C] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
                    <span>When to set up</span>
                  </dt>
                  <dd className="text-sm font-extrabold font-mono tabular-nums text-[#0A0A0A] mt-1">
                    {selectedUnit.standardSetupMinutesBefore} min before
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#5C5C5C] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#0A0A0A]" aria-hidden="true" />
                    <span>Packing venue</span>
                  </dt>
                  <dd className="text-sm font-semibold text-[#0A0A0A] mt-1">
                    {selectedUnit.packingVenueDefault}
                  </dd>
                </div>
              </dl>
            </>
          )}

          <div className="pt-4 border-t border-[#0A0A0A]/[0.06] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-[#0A0A0A]">
                {isLeadershipRole(profile.role) || profile.unitId === selectedUnit.id
                  ? `Teammates (${unitMembers.length})`
                  : 'Unit teammates'}
              </h4>
            </div>

            {!isLeadershipRole(profile.role) && profile.unitId !== selectedUnit.id ? (
              <EmptyState
                illustration="lock"
                title="Visible to this unit and leadership"
                description="For privacy, members only see teammates in their own unit."
              />
            ) : unitMembers.length === 0 ? (
              <EmptyState
                illustration="team"
                unitId={selectedUnit.id}
                title={`No teammates in ${selectedUnit.name} yet`}
                description="Members will appear here once they join this unit."
              />
            ) : (
              <div className="space-y-2">
                {unitMembers.map((member) => (
                  <div
                    key={member.uid}
                    className="px-4 py-3 rounded-2xl bg-[#FAFAF7] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0A0A0A] truncate">
                          {member.displayName}
                        </p>
                        <p className="text-xs text-[#5C5C5C]">
                          {ROLE_LABELS[member.role]}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#5C5C5C] shrink-0">
                      {member.memberCode}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    </motion.div>
  );
}
