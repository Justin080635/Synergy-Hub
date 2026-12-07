import React, { useState } from 'react';
import { motion } from 'motion/react';
import { CalendarClock, Database, Plus, Trash2 } from 'lucide-react';
import { Button, Card, Chip, EmptyState } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { DAY_NAMES, formatTime12Hour, isRehearsalSchedule } from '../domain/schedule';
import type { ServiceSchedule } from '../types/synergy';

interface ServiceDraft {
  id?: string;
  name: string;
  dayOfWeek: number;
  startTime: string;
  setupDayOfWeek: number;
  setupTime: string;
  isActive: boolean;
}

const EMPTY_DRAFT: ServiceDraft = {
  name: '',
  dayOfWeek: 0,
  startTime: '09:00',
  setupDayOfWeek: 6,
  setupTime: '15:00',
  isActive: true,
};

const REHEARSAL_DRAFT: ServiceDraft = {
  name: 'Saturday Rehearsal',
  dayOfWeek: 6,
  startTime: '16:30',
  setupDayOfWeek: 6,
  setupTime: '15:00',
  isActive: true,
};

export function ServiceSettingsView() {
  const {
    profile,
    services,
    servicesInitializedInDb,
    saveServiceSchedule,
    deleteServiceSchedule,
    seedPhase2SampleData,
  } = useAuth();

  const [editingDraft, setEditingDraft] = useState<ServiceDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  if (!profile) return null;

  const isAdminOrHod = profile.role === 'admin' || profile.role === 'hod';
  if (!isAdminOrHod) {
    return (
      <Card padding="none" className="max-w-lg mx-auto">
        <EmptyState
          illustration="lock"
          title="Admin or HOD access needed"
          description="Only Admins and the Head of Department can change weekly service schedules and setup times."
        />
      </Card>
    );
  }

  const startEdit = (svc: ServiceSchedule) => {
    setEditingDraft({
      id: svc.id,
      name: svc.name,
      dayOfWeek: svc.dayOfWeek,
      startTime: svc.startTime,
      setupDayOfWeek: svc.setupDayOfWeek,
      setupTime: svc.setupTime,
      isActive: svc.isActive,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft || editingDraft.name.trim().length < 2) return;
    setSaving(true);
    try {
      await saveServiceSchedule({
        id: editingDraft.id,
        name: editingDraft.name,
        dayOfWeek: editingDraft.dayOfWeek,
        startTime: editingDraft.startTime,
        setupDayOfWeek: editingDraft.setupDayOfWeek,
        setupTime: editingDraft.setupTime,
        timezone: 'Africa/Lagos',
        isActive: editingDraft.isActive,
      });
      setEditingDraft(null);
    } finally {
      setSaving(false);
    }
  };

  const handleSeedAll = async () => {
    setSeeding(true);
    try {
      await seedPhase2SampleData();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6 max-w-4xl"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-extrabold tracking-tight text-[#0A0A0A] leading-tight">
            Service schedule
          </h2>
          <p className="text-sm text-[#5C5C5C] mt-1">
            Set weekly service days, start times, and when to set up in{' '}
            <span className="font-mono text-xs text-[#0A0A0A]">Africa/Lagos</span>. Every
            member countdown updates automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outlined"
            onClick={() => setEditingDraft({ ...REHEARSAL_DRAFT })}
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
          >
            Add rehearsal
          </Button>
          <Button
            variant="primary"
            onClick={() => setEditingDraft({ ...EMPTY_DRAFT })}
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
          >
            Add service
          </Button>
        </div>
      </div>

      {/* Add / Edit Service Form (Sticky bottom CTA on mobile) */}
      {editingDraft && (
        <Card padding="md" className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-extrabold text-[#0A0A0A]">
              {editingDraft.id ? 'Edit service schedule' : 'New recurring service'}
            </h3>
            <Chip tone="accent">Africa/Lagos (WAT)</Chip>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="service-name"
                className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
              >
                Service name
              </label>
              <input
                id="service-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                placeholder="e.g. The Experience"
                value={editingDraft.name}
                onChange={(e) =>
                  setEditingDraft({ ...editingDraft, name: e.target.value })
                }
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="service-day"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Service day
                </label>
                <select
                  id="service-day"
                  value={editingDraft.dayOfWeek}
                  onChange={(e) =>
                    setEditingDraft({
                      ...editingDraft,
                      dayOfWeek: Number(e.target.value),
                    })
                  }
                  className="w-full min-h-[44px] pl-4 pr-9 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {DAY_NAMES.map((day, idx) => (
                    <option key={day} value={idx}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="service-start-time"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Service start time
                </label>
                <input
                  id="service-start-time"
                  type="time"
                  required
                  value={editingDraft.startTime}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, startTime: e.target.value })
                  }
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 font-mono text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-day"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  Setup day
                </label>
                <select
                  id="setup-day"
                  value={editingDraft.setupDayOfWeek}
                  onChange={(e) =>
                    setEditingDraft({
                      ...editingDraft,
                      setupDayOfWeek: Number(e.target.value),
                    })
                  }
                  className="w-full min-h-[44px] pl-4 pr-9 py-2.5 rounded-xl border border-[#0A0A0A]/15 bg-white text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {DAY_NAMES.map((day, idx) => (
                    <option key={day} value={idx}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="setup-time"
                  className="block text-xs font-bold text-[#0A0A0A] mb-1.5"
                >
                  When to set up by
                </label>
                <input
                  id="setup-time"
                  type="time"
                  required
                  value={editingDraft.setupTime}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, setupTime: e.target.value })
                  }
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0A0A0A]/15 font-mono text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-medium text-[#0A0A0A]">
              <input
                type="checkbox"
                checked={editingDraft.isActive}
                onChange={(e) =>
                  setEditingDraft({ ...editingDraft, isActive: e.target.checked })
                }
                className="w-4 h-4 accent-[#0A0A0A]"
              />
              <span>Show this service in member countdowns</span>
            </label>

            <div className="sticky bottom-[84px] sm:static glass-surface sm:bg-transparent sm:backdrop-blur-none sm:border-0 sm:shadow-none -mx-2 px-3 py-3 sm:mx-0 sm:p-0 sm:pt-3 sm:border-t sm:border-[#0A0A0A]/[0.06] rounded-full sm:rounded-none flex items-center justify-end gap-2.5">
              <Button variant="outlined" onClick={() => setEditingDraft(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={saving}
                loadingLabel="Saving..."
              >
                Save schedule
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Existing Services List */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-6 py-4 border-b border-[#0A0A0A]/[0.06] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-[#0A0A0A]">
                Weekly services ({services.length})
              </h3>
              <p className="text-xs text-[#5C5C5C]">
                {servicesInitializedInDb
                  ? 'Synced with Firestore'
                  : 'Showing defaults — edit or load sample data to save'}
              </p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#0A0A0A]/[0.06]">
          {services.map((svc) => (
            <div
              key={svc.id}
              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-extrabold text-[#0A0A0A]">{svc.name}</h4>
                  {isRehearsalSchedule(svc) && (
                    <Chip tone="accent">Rehearsal</Chip>
                  )}
                  <Chip tone={svc.isActive ? 'success' : 'neutral'}>
                    {svc.isActive ? 'Active' : 'Paused'}
                  </Chip>
                </div>
                <p className="text-xs text-[#5C5C5C] font-mono tabular-nums">
                  {DAY_NAMES[svc.dayOfWeek]} · {formatTime12Hour(svc.startTime)} · Setup{' '}
                  {DAY_NAMES[svc.setupDayOfWeek]} by {formatTime12Hour(svc.setupTime)}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button variant="outlined" size="sm" onClick={() => startEdit(svc)}>
                  Edit
                </Button>
                {profile.role === 'admin' && services.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${svc.name}`}
                    onClick={() => deleteServiceSchedule(svc.id)}
                    className="min-h-[44px] min-w-[44px] rounded-full border border-[#0A0A0A]/12 bg-white text-[#5C5C5C] hover:text-[#DC2626] hover:border-[#DC2626]/30 hover:bg-[#FEF2F2] flex items-center justify-center transition-colors active:scale-95"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Preview & Sample Data Seed Card */}
      <Card padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-start gap-3.5">
          <span className="w-11 h-11 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold text-[#0A0A0A]">
              Load sample preview data
            </h3>
            <p className="text-xs text-[#5C5C5C] mt-1 max-w-xl leading-relaxed">
              Adds the four ministry units, both weekly services, 3 sample members, one
              upcoming roster entry per unit, checklist tasks, and unit/HOD KPIs into
              Firestore so your team can preview everything right away.
            </p>
          </div>
        </div>

        <Button
          variant="secondary"
          loading={seeding}
          loadingLabel="Loading data..."
          onClick={handleSeedAll}
        >
          Load sample data
        </Button>
      </Card>
    </motion.div>
  );
}
