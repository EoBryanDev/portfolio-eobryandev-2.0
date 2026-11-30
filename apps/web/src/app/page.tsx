import { connection } from 'next/server';
import { Suspense } from 'react';
import { PersonaWords } from '@/components/PersonaWords';
import {
  CareerSkeleton,
  HeroSkeleton,
  ProjectsSkeleton,
  TechStackSkeleton,
} from '@/components/section-state';
import { CareerSection } from '@/content/sections/career';
import { HeroSection } from '@/content/sections/hero';
import { ProjectsSection } from '@/content/sections/projects';
import { StorySectionGate } from '@/content/sections/story';
import { TechStackSection } from '@/content/sections/tech-stack';

export default async function Home() {
  // Render per request; never prerendered at build (CI has no API). D-218-3
  await connection();
  // Each API section has its own Suspense boundary, so the fetches run in
  // parallel and one failing section never blocks or hides the others.
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <main className="flex-1">
        <Suspense fallback={<HeroSkeleton />}>
          <HeroSection />
        </Suspense>
        <PersonaWords />
        <Suspense fallback={null}>
          <StorySectionGate />
        </Suspense>
        <Suspense fallback={<TechStackSkeleton />}>
          <TechStackSection />
        </Suspense>
        <Suspense fallback={<CareerSkeleton />}>
          <CareerSection />
        </Suspense>
        <Suspense fallback={<ProjectsSkeleton />}>
          <ProjectsSection />
        </Suspense>
      </main>
    </div>
  );
}
