"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "motion/react";
import { cn } from "@/lib/utils";

const DETACH_THRESHOLD_PX = -68;
const REDOCK_THRESHOLD_PX = -42;
const FLING_MIN_PULL_PX = -32;
const FLING_VELOCITY_THRESHOLD = -0.45;
const DOCK_SPRING = { stiffness: 420, damping: 32, mass: 0.9 } as const;
const DETACH_SPRING = { stiffness: 360, damping: 24, mass: 0.85 } as const;
const ROTATE_SPRING = { stiffness: 260, damping: 22, mass: 0.7 } as const;
const OPEN_SPRING = {
  type: "spring" as const,
  stiffness: 360,
  damping: 36,
  mass: 0.9,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface PluckableBottomSheetProps {
  panelRef: RefObject<HTMLElement | null>;
  scrimKey: string;
  panelKey: string;
  maxWidthClassName: string;
  maxHeightClassName: string;
  onScrimClick: () => void;
  onPluckClose: () => void;
  children: ReactNode;
}

export function PluckableBottomSheet({
  panelRef,
  scrimKey,
  panelKey,
  maxWidthClassName,
  maxHeightClassName,
  onScrimClick,
  onPluckClose,
  children,
}: PluckableBottomSheetProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isDetached, setIsDetached] = useState(false);
  const [isPluckClosing, setIsPluckClosing] = useState(false);

  const onPluckCloseRef = useRef(onPluckClose);
  useEffect(() => {
    onPluckCloseRef.current = onPluckClose;
  }, [onPluckClose]);

  const unmountedRef = useRef(false);
  const prevCursorRef = useRef<string | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    vy: number;
    detached: boolean;
    isTouch: boolean;
  } | null>(null);
  const animControlsRef = useRef<Array<{ stop: () => void }>>([]);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateTarget = useMotionValue(0);
  const rotate = useSpring(rotateTarget, ROTATE_SPRING);
  const scale = useMotionValue(1);
  const bottomRadius = useMotionValue(0);
  const shadowProgress = useMotionValue(0);
  const cardOpacity = useMotionValue(1);
  const scrimFactor = useMotionValue(1);

  const boxShadow = useTransform(shadowProgress, (p) => {
    const t = clamp(p, 0, 1);
    const offsetY = -24 + t * 56;
    const blur = 64 + t * 20;
    const spread = -12 + t * 4;
    const shadowAlpha = 0.85 + t * 0.08;
    const edgeAlpha = t * 0.16;
    return `0 ${offsetY}px ${blur}px ${spread}px rgba(0, 0, 0, ${shadowAlpha.toFixed(
      3
    )}), inset 0 0 0 1px rgba(255, 255, 255, ${edgeAlpha.toFixed(3)})`;
  });

  const stopActiveAnimations = useCallback(() => {
    for (const ctrl of animControlsRef.current) {
      ctrl.stop();
    }
    animControlsRef.current = [];
  }, []);

  const restoreBodyCursor = useCallback(() => {
    if (prevCursorRef.current !== null && typeof document !== "undefined") {
      document.body.style.cursor = prevCursorRef.current;
      prevCursorRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopActiveAnimations();
      restoreBodyCursor();
    };
  }, [stopActiveAnimations, restoreBodyCursor]);

  const springBackToDock = useCallback(() => {
    stopActiveAnimations();
    animControlsRef.current = [
      animate(x, 0, DOCK_SPRING),
      animate(y, 0, DOCK_SPRING),
      animate(scale, 1, DOCK_SPRING),
      animate(bottomRadius, 0, DOCK_SPRING),
      animate(shadowProgress, 0, DOCK_SPRING),
      animate(scrimFactor, 1, DOCK_SPRING),
    ];
    rotateTarget.set(0);
  }, [
    stopActiveAnimations,
    x,
    y,
    scale,
    bottomRadius,
    shadowProgress,
    scrimFactor,
    rotateTarget,
  ]);

  const dismissAsPluckedCard = useCallback(
    (vx: number, isTouch: boolean) => {
      stopActiveAnimations();
      setIsPluckClosing(true);

      const reduced = prefersReducedMotion();
      const targetX = x.get() + clamp(vx * 110, -90, 90);
      const targetY = y.get() - 110;
      const targetRotate = rotateTarget.get() + clamp(vx * 8, -6, 6);

      const controls = reduced
        ? [
            animate(cardOpacity, 0, { duration: 0.12, ease: "easeOut" }),
            animate(scrimFactor, 0, { duration: 0.12, ease: "easeOut" }),
          ]
        : [
            animate(x, targetX, { duration: 0.24, ease: [0.22, 1, 0.36, 1] }),
            animate(y, targetY, { duration: 0.24, ease: [0.22, 1, 0.36, 1] }),
            animate(scale, 0.86, { duration: 0.24, ease: [0.22, 1, 0.36, 1] }),
            ...(!isTouch
              ? [animate(bottomRadius, 28, { duration: 0.2, ease: "easeOut" })]
              : []),
            animate(cardOpacity, 0, {
              duration: 0.22,
              ease: [0.32, 0, 0.67, 0],
            }),
            animate(scrimFactor, 0, { duration: 0.24, ease: "easeOut" }),
          ];

      if (!reduced) {
        rotateTarget.set(targetRotate);
      }

      animControlsRef.current = controls;

      Promise.all(controls.map((c) => c.finished)).then(() => {
        if (!unmountedRef.current) {
          onPluckCloseRef.current();
        }
      });
    },
    [
      stopActiveAnimations,
      x,
      y,
      rotateTarget,
      scale,
      bottomRadius,
      cardOpacity,
      scrimFactor,
    ]
  );

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (isPluckClosing) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      stopActiveAnimations();

      const now = performance.now();
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: now,
        vx: 0,
        vy: 0,
        detached: false,
        isTouch: e.pointerType === "touch",
      };

      setIsDragging(true);
      setIsDetached(false);

      if (typeof document !== "undefined") {
        prevCursorRef.current = document.body.style.cursor;
        document.body.style.cursor = "grabbing";
      }

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    },
    [isPluckClosing, stopActiveAnimations]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;

      const now = performance.now();
      const dt = Math.max(1, now - state.lastTime);
      const instVx = (e.clientX - state.lastX) / dt;
      const instVy = (e.clientY - state.lastY) / dt;
      state.vx = state.vx * 0.5 + instVx * 0.5;
      state.vy = state.vy * 0.5 + instVy * 0.5;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.lastTime = now;

      const rawDx = e.clientX - state.startX;
      const rawDy = e.clientY - state.startY;
      let justRedocked = false;

      if (!state.detached && rawDy <= DETACH_THRESHOLD_PX) {
        state.detached = true;
        setIsDetached(true);
        stopActiveAnimations();
        animControlsRef.current = [
          animate(scale, 0.94, DETACH_SPRING),
          ...(!state.isTouch
            ? [
                animate(bottomRadius, 24, DETACH_SPRING),
                animate(shadowProgress, 1, { duration: 0.18, ease: "easeOut" }),
              ]
            : []),
          animate(scrimFactor, 0.55, { duration: 0.2, ease: "easeOut" }),
        ];
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          try {
            navigator.vibrate(10);
          } catch {}
        }
      } else if (state.detached && rawDy > REDOCK_THRESHOLD_PX) {
        state.detached = false;
        justRedocked = true;
        setIsDetached(false);
        stopActiveAnimations();
        const progress = clamp(-rawDy / Math.abs(DETACH_THRESHOLD_PX), 0, 1);
        animControlsRef.current = [
          animate(scale, 1 - progress * 0.04, { duration: 0.16, ease: "easeOut" }),
          ...(!state.isTouch
            ? [
                animate(bottomRadius, progress * 18, { duration: 0.16, ease: "easeOut" }),
                animate(shadowProgress, progress * 0.55, { duration: 0.16, ease: "easeOut" }),
              ]
            : []),
          animate(scrimFactor, 1, { duration: 0.18, ease: "easeOut" }),
        ];
      }

      if (state.detached) {
        const over = rawDy - DETACH_THRESHOLD_PX;
        x.set(rawDx * 0.72);
        y.set(DETACH_THRESHOLD_PX * 0.85 + over);
        rotateTarget.set(clamp(-rawDx * 0.022 - state.vx * 5, -7, 7));
      } else if (rawDy <= 0) {
        const progress = clamp(-rawDy / Math.abs(DETACH_THRESHOLD_PX), 0, 1);
        x.set(rawDx * (0.18 + progress * 0.54));
        y.set(rawDy * 0.85);
        rotateTarget.set(clamp(-rawDx * (0.01 + progress * 0.012), -4, 4));
        if (!justRedocked) {
          scale.set(1 - progress * 0.04);
          if (!state.isTouch) {
            bottomRadius.set(progress * 18);
            shadowProgress.set(progress * 0.55);
          }
        }
      } else {
        x.set(rawDx * 0.08);
        y.set(Math.min(22, rawDy * 0.18));
        rotateTarget.set(0);
        if (!justRedocked) {
          scale.set(1);
          if (!state.isTouch) {
            bottomRadius.set(0);
            shadowProgress.set(0);
          }
        }
      }
    },
    [stopActiveAnimations, x, y, scale, bottomRadius, shadowProgress, scrimFactor, rotateTarget]
  );

  const cancelActiveDrag = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setIsDragging(false);
    setIsDetached(false);
    restoreBodyCursor();
    springBackToDock();
  }, [restoreBodyCursor, springBackToDock]);

  useEffect(() => {
    window.addEventListener("blur", cancelActiveDrag);
    return () => window.removeEventListener("blur", cancelActiveDrag);
  }, [cancelActiveDrag]);

  const handlePointerEnd = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;

      const rawDy = e.clientY - state.startY;
      const shouldDismiss =
        state.detached ||
        (rawDy <= FLING_MIN_PULL_PX && state.vy <= FLING_VELOCITY_THRESHOLD);
      const releaseVx = state.vx;
      const isTouch = state.isTouch;

      dragRef.current = null;
      setIsDragging(false);
      restoreBodyCursor();

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}

      if (shouldDismiss) {
        dismissAsPluckedCard(releaseVx, isTouch);
      } else {
        setIsDetached(false);
        springBackToDock();
      }
    },
    [restoreBodyCursor, dismissAsPluckedCard, springBackToDock]
  );

  return (
    <>
      <motion.div
        key={scrimKey}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: isPluckClosing ? 0.01 : 0.24 } }}
        transition={{ duration: 0.24, ease: "easeOut" }}
        onClick={isPluckClosing ? undefined : onScrimClick}
        className={cn(
          "fixed inset-0",
          isPluckClosing && "pointer-events-none"
        )}
      >
        <motion.div
          style={{ opacity: scrimFactor }}
          className="h-full w-full bg-black/72 sm:bg-black/55 sm:backdrop-blur-md"
        />
      </motion.div>

      <motion.div
        key={panelKey}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={
          isPluckClosing
            ? { opacity: 0, transition: { duration: 0.01 } }
            : { y: "100%" }
        }
        transition={OPEN_SPRING}
        className={cn(
          "relative z-10 flex w-full",
          maxWidthClassName,
          maxHeightClassName,
          isPluckClosing && "pointer-events-none"
        )}
      >
        <motion.aside
          ref={panelRef}
          tabIndex={-1}
          style={{
            x,
            y,
            rotate,
            scale,
            opacity: cardOpacity,
            borderBottomLeftRadius: bottomRadius,
            borderBottomRightRadius: bottomRadius,
            boxShadow,
            transformOrigin: "50% 10%",
          }}
          className={cn(
            "relative flex w-full flex-col overflow-hidden rounded-t-3xl bg-[var(--background)] border-t sm:border-x border-white/10 focus:outline-none",
            maxHeightClassName,
            (isDragging || isDetached) && "select-none"
          )}
        >
          {children}

          <div
            aria-hidden="true"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onLostPointerCapture={cancelActiveDrag}
            data-grab-handle="true"
            className="group absolute top-0 left-1/2 z-30 hidden sm:flex h-7 w-28 -translate-x-1/2 items-start justify-center pt-2.5 cursor-grab active:cursor-grabbing touch-none select-none"
          >
            <span
              className={cn(
                "block h-1 rounded-full transition-all duration-150",
                isDetached
                  ? "w-14 bg-white/85"
                  : isDragging
                    ? "w-12 bg-white/65"
                    : "w-10 bg-white/30 group-hover:w-12 group-hover:bg-white/55"
              )}
            />
          </div>
        </motion.aside>
      </motion.div>
    </>
  );
}
