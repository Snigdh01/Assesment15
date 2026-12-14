import type { Metadata } from "next";
import { Nav } from "@/components/landing/Nav";
import { Hero } from "@/components/landing/Hero";
import { Sections } from "@/components/landing/Sections";

export const metadata: Metadata = {
  title: "SupplySphere — The operating system for manufacturing"
};

export default function LandingPage() {
  return (
    <div className="bg-paper">
      <Nav />
      <Hero />
      <Sections />
    </div>
  );
}
