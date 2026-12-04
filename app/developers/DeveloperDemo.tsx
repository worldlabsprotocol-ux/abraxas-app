"use client";

import { ConceptDemoVideo } from "@/components/home/ConceptDemoVideo";
import { BuildIntegrateCinematicDemo } from "@/components/home/cinematic/BuildIntegrateCinematicDemo";

export function DeveloperDemo() {
  return <ConceptDemoVideo demo={BuildIntegrateCinematicDemo} id="developers-demo" />;
}
