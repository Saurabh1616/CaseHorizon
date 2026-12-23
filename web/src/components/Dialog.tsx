"use client";

import React, { useEffect, useRef } from "react";
import AnimatedContent from "@/components/react-bits/AnimatedContent";

interface Props {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function Dialog({ label, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // Native modal: Escape, focus trap and focus return come from the browser.
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  // The label changes when the dialog moves on to another item: start that one at the top.
  useEffect(() => scroller.current?.scrollTo(0, 0), [label]);
  const close = () => ref.current?.close();

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-center justify-center bg-transparent p-3 text-ink backdrop:bg-ink/50 open:flex md:p-6"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <AnimatedContent
        trigger="mount"
        distance={24}
        duration={0.35}
        className="relative w-full max-w-4xl overflow-hidden rounded-lg bg-sheet"
      >
        <button onClick={close} className="button absolute top-3 right-3 z-10 bg-sheet">
          Close
        </button>
        <div ref={scroller} className="max-h-[92dvh] overflow-y-auto">{children}</div>
      </AnimatedContent>
    </dialog>
  );
}
