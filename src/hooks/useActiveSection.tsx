
"use client";

import { useEffect, useState } from "react";

const sections = [
  "home",
  "features",
  "pricing",
  "about",
  "faqs",
  "contact",
];

export function useActiveSection() {
  const [activeSection, setActiveSection] = useState("home");

  useEffect(() => {
    const handleScroll = () => {
      // Highlight Home when at the very top
      if (window.scrollY < 100) {
        setActiveSection("home");
        return;
      }

      const offset = 150;
      let currentSection = "home";

      for (const id of sections) {
        const element = document.getElementById(id);

        if (element) {
          const top = element.getBoundingClientRect().top;

          if (top <= offset) {
            currentSection = id;
          }
        }
      }

      setActiveSection(currentSection);
    };

    window.addEventListener("scroll", handleScroll, {
      passive: true,
    });

    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  return activeSection;
}
