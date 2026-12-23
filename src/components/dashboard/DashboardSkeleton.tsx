import React from 'react';

export const DashboardSkeleton: React.FC<{ variant: 'student' | 'teacher' }> = ({ variant }) => (
  <div className="space-y-6" aria-busy="true" aria-label={`Loading ${variant} dashboard`}>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-2">
        <div className="tone-wireframe-bone h-4 w-48 rounded-full" />
        <div className="tone-wireframe-bone h-10 w-72 rounded-xl" />
      </div>
      <div className="tone-wireframe-bone h-10 w-40 rounded-full" />
    </div>

    <div className={`grid gap-4 ${variant === 'teacher' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {Array.from({ length: variant === 'teacher' ? 4 : 3 }).map((_, idx) => (
        <div key={idx} className="tone-paper space-y-3 p-5">
          <div className="tone-wireframe-bone h-3.5 w-24 rounded-full" />
          <div className="tone-wireframe-bone h-8 w-20 rounded-lg" />
          <div className="tone-wireframe-bone h-3 w-36 rounded-full" />
        </div>
      ))}
    </div>

    <div className="tone-paper space-y-4 p-5 sm:p-6">
      <div className="tone-wireframe-bone h-5 w-44 rounded-full" />
      <div className="space-y-3">
        <div className="tone-wireframe-bone h-16 w-full rounded-xl" />
        <div className="tone-wireframe-bone h-16 w-full rounded-xl" />
        <div className="tone-wireframe-bone h-16 w-full rounded-xl" />
      </div>
    </div>
  </div>
);
