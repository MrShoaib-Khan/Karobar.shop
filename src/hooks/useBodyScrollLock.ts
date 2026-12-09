"use client";

import { useEffect } from "react";

let locks = 0;
let original = "";

/** Prevents the page behind a drawer/modal from scrolling while `active`. */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    if (locks === 0) {
      original = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) document.body.style.overflow = original;
    };
  }, [active]);
}
