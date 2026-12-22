import React from 'react';

export const LandingWireframe: React.FC = () => (
  <div className="min-h-dvh bg-[var(--tone-canvas)] px-5 pb-16 pt-24 sm:px-6">
    <div className="mx-auto max-w-6xl">
      <div className="mx-auto mb-16 flex h-12 max-w-[920px] items-center justify-between rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4">
        <div className="tone-wireframe-bone h-5 w-28 rounded-full" />
        <div className="hidden gap-4 sm:flex">
          <div className="tone-wireframe-bone h-4 w-16 rounded-full" />
          <div className="tone-wireframe-bone h-4 w-16 rounded-full" />
          <div className="tone-wireframe-bone h-4 w-16 rounded-full" />
        </div>
        <div className="tone-wireframe-bone h-8 w-24 rounded-full" />
      </div>
      <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
        <div className="space-y-5 lg:col-span-6">
          <div className="tone-wireframe-bone h-4 w-44 rounded-full" />
          <div className="tone-wireframe-bone h-12 w-full max-w-md rounded-xl" />
          <div className="tone-wireframe-bone h-12 w-4/5 max-w-sm rounded-xl" />
          <div className="tone-wireframe-bone h-5 w-full max-w-md rounded-md" />
          <div className="tone-wireframe-bone h-11 w-44 rounded-full" />
        </div>
        <div className="lg:col-span-6">
          <div className="rounded-[24px] border border-[var(--tone-border)] bg-[var(--tone-paper)] p-6">
            <div className="tone-wireframe-bone mb-5 h-5 w-48 rounded-full" />
            <div className="space-y-3">
              <div className="tone-wireframe-bone h-16 w-full rounded-2xl" />
              <div className="tone-wireframe-bone h-16 w-full rounded-2xl" />
              <div className="tone-wireframe-bone h-16 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
);

export const AuthWireframe: React.FC = () => (
  <div className="flex min-h-dvh items-center justify-center bg-[var(--tone-canvas)] p-6">
    <div className="w-full max-w-[460px] space-y-5 rounded-[28px] border border-[var(--tone-border)] bg-[var(--tone-paper)] p-8">
      <div className="tone-wireframe-bone mx-auto h-20 w-20 rounded-full" />
      <div className="tone-wireframe-bone mx-auto h-7 w-48 rounded-lg" />
      <div className="tone-wireframe-bone h-11 w-full rounded-full" />
      <div className="tone-wireframe-bone h-11 w-full rounded-xl" />
      <div className="tone-wireframe-bone h-11 w-full rounded-xl" />
      <div className="tone-wireframe-bone h-12 w-full rounded-full" />
    </div>
  </div>
);

export const WorkspaceWireframe: React.FC = () => (
  <div className="min-h-dvh bg-[var(--tone-canvas)] px-5 pb-16 pt-24 sm:px-6">
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="tone-wireframe-bone h-4 w-32 rounded-full" />
          <div className="tone-wireframe-bone h-9 w-64 rounded-xl" />
        </div>
        <div className="tone-wireframe-bone h-10 w-36 rounded-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tone-wireframe-bone h-28 rounded-2xl" />
        <div className="tone-wireframe-bone h-28 rounded-2xl" />
        <div className="tone-wireframe-bone h-28 rounded-2xl" />
      </div>
      <div className="tone-wireframe-bone h-64 w-full rounded-2xl" />
    </div>
  </div>
);
