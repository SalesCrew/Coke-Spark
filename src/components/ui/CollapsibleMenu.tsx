"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { KurtiAiLabel, KurtiInformation, KurtiInputNotice } from "@/components/kurti/KurtiDisclosure";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import {
  BookOpen,
  FileText,
  ChevronLeft,
  Clock,
  Home,
  LogOut,
  Mail,
  MessageCircle,
  SendHorizontal,
  SlidersHorizontal,
  Type,
  User,
} from "lucide-react";
import { useGmTextScale } from "@/components/dashboard/GmTextScaleProvider";
import {
  fetchGmKurtiMessages,
  sendGmKurtiMessage,
  type GmKurtiMessage,
} from "@/lib/api/backend";

export interface MenuItem {
  label: string;
  icon: React.ReactNode;
  href?: string;
  action?: "navigate" | "logout";
  tone?: "default" | "danger";
  isNew?: boolean;
}

interface CollapsibleMenuProps {
  items: MenuItem[];
  defaultIndex?: number;
  onSelect?: (index: number, item: MenuItem) => void;
  onLogout?: () => void;
  enableKurti?: boolean;
  kurtiWorkspace?: "gm" | "sm";
  featureKurti?: boolean;
  kurtiMaxWidth?: number;
  enableClickToggle?: boolean;
  /** Opt-in supplied only by the SM Home menu. */
  smMessages?: { unreadCount: number | null; panel: React.ReactNode };
  gmActionBriefings?: { unreadCount: number; render: (onBack: () => void) => React.ReactNode };
  gmBriefings?: { unreadCount: number | null; available: boolean; loading: boolean; error: boolean; onOpen: (rect: DOMRect) => void };
}

const HOLD_DELAY = 300;
const CLICK_MOVE_TOLERANCE = 18;
const ITEM_HEIGHT = 30;
const CARD_PADDING = 5;
const SETTINGS_PANEL_HEIGHT = 104;
const CHAT_PANEL_HEIGHT = 604;
const TEXT_SCALE_EFFECTIVE_FACTOR = 0.8;
const KURTI_TALKING_VIDEO = "/kurti-talking.mp4";
const KURTI_THINKING_VIDEO = "/kurti-thinking.mp4";

type KurtiTypingState = {
  messageId: string;
  content: string;
  visibleLength: number;
};

type KurtiMotion = "idle" | "thinking" | "talking";

function KurtiMarkdown({ content, isTyping = false }: { content: string; isTyping?: boolean }) {
  return (
    <div className={`gm-kurti-markdown${isTyping ? " gm-kurti-markdown--typing" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="gm-kurti-table-wrap">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

const KURTI_WELCOME_MESSAGE: GmKurtiMessage = {
  id: "kurti-welcome",
  role: "assistant",
  content: "Servus! Wobei kann ich dir heute helfen?",
  createdAt: "",
  expiresAt: "",
};

export const defaultMenuItems: MenuItem[] = [
  { label: "Home", icon: <Home size={11} strokeWidth={1.8} /> },
  { label: "Zeiterfassung", icon: <Clock size={11} strokeWidth={1.8} /> },
  { label: "Profil", icon: <User size={11} strokeWidth={1.8} /> },
];

export function CollapsibleMenu({
  items,
  defaultIndex = 0,
  onSelect,
  onLogout,
  enableKurti = false,
  kurtiWorkspace = "gm",
  featureKurti = false,
  kurtiMaxWidth = 606,
  enableClickToggle = false,
  smMessages,
  gmBriefings,
  gmActionBriefings,
}: CollapsibleMenuProps) {
  const [activeIndex, setActiveIndex] = useState(defaultIndex);
  const [expanded, setExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [actionBriefingsOpen, setActionBriefingsOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<GmKurtiMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [chatConfigured, setChatConfigured] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatExpiresAt, setChatExpiresAt] = useState<string | null>(null);
  const [chatTyping, setChatTyping] = useState<KurtiTypingState | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const sliderTrackRef = useRef<HTMLDivElement>(null);
  const chatMessagesRef = useRef<HTMLDivElement>(null);
  const kurtiVideoRef = useRef<HTMLVideoElement>(null);
  const isHolding = useRef(false);
  const holdActivated = useRef(false);
  const pointerMoved = useRef(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const activePointerId = useRef<number | null>(null);
  const gestureStartedExpanded = useRef(false);
  const pressedRowIndex = useRef<number | null>(null);
  const [sliderPressed, setSliderPressed] = useState(false);
  const {
    previewPercent: textScalePercent,
    setPreviewPercent: setTextScalePreviewPercent,
    commitPreviewPercent: commitTextScalePreviewPercent,
    resetPreviewPercent: resetTextScalePreviewPercent,
  } = useGmTextScale();
  const textScaleProgress = Math.min(100, Math.max(0, textScalePercent * 2));
  const sliderDraftPercentRef = useRef(textScalePercent);
  const utilityPanelOpen = settingsOpen || chatOpen || messagesOpen || actionBriefingsOpen;
  const messagesEnabled = Boolean(smMessages);
  useEffect(() => {
    if (!actionBriefingsOpen) return;
    const frame = requestAnimationFrame(() => containerRef.current
      ?.querySelector<HTMLButtonElement>("[data-gm-action-briefings-back]")
      ?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [actionBriefingsOpen]);

  useEffect(() => {
    if (!messagesOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      // Focusing the offscreen panel during its slide must not scroll the track.
      container.scrollLeft = 0;
      container.querySelector<HTMLButtonElement>("[data-sm-inbox-back]")?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messagesOpen]);

  useEffect(() => {
    if (!expanded || typeof window === "undefined") return;

    const body = document.body;
    const root = document.documentElement;
    const scrollY = window.scrollY;
    const previousBody = {
      overflow: body.style.overflow,
      overscrollBehavior: body.style.overscrollBehavior,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    };
    const previousRoot = {
      overflow: root.style.overflow,
      overscrollBehavior: root.style.overscrollBehavior,
    };

    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";

    return () => {
      root.style.overflow = previousRoot.overflow;
      root.style.overscrollBehavior = previousRoot.overscrollBehavior;
      body.style.overflow = previousBody.overflow;
      body.style.overscrollBehavior = previousBody.overscrollBehavior;
      body.style.position = previousBody.position;
      body.style.top = previousBody.top;
      body.style.width = previousBody.width;
      window.scrollTo(0, scrollY);
    };
  }, [expanded]);

  useEffect(() => {
    if (!chatOpen) return;
    const frameId = window.requestAnimationFrame(() => {
      const container = chatMessagesRef.current;
      if (container) container.scrollTop = container.scrollHeight;
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [chatMessages, chatOpen, chatTyping?.visibleLength]);

  useEffect(() => {
    if (!chatOpen || !enableKurti) return;
    let cancelled = false;
    setChatLoading(true);
    setChatError(null);
    fetchGmKurtiMessages(kurtiWorkspace)
      .then((payload) => {
        if (cancelled) return;
        setChatMessages(payload.messages ?? []);
        setChatConfigured(payload.configured);
        setChatExpiresAt(payload.expiresAt);
      })
      .catch((error) => {
        if (cancelled) return;
        setChatError(error instanceof Error ? error.message : "Kurti konnte nicht geladen werden.");
      })
      .finally(() => {
        if (!cancelled) setChatLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chatOpen, enableKurti, kurtiWorkspace]);

  useEffect(() => {
    if (!chatExpiresAt) return;
    const expiresAtMs = Date.parse(chatExpiresAt);
    if (!Number.isFinite(expiresAtMs)) return;
    const clearMemory = () => {
      setChatMessages([]);
      setChatExpiresAt(null);
      setChatTyping(null);
    };
    const delayMs = expiresAtMs - Date.now();
    if (delayMs <= 0) {
      clearMemory();
      return;
    }
    const timeoutId = window.setTimeout(clearMemory, delayMs);
    return () => window.clearTimeout(timeoutId);
  }, [chatExpiresAt]);

  useEffect(() => {
    if (!chatTyping) return;
    if (chatTyping.visibleLength >= chatTyping.content.length) {
      const finishId = window.setTimeout(() => {
        setChatTyping((current) => current?.messageId === chatTyping.messageId ? null : current);
      }, 110);
      return () => window.clearTimeout(finishId);
    }

    const chunkSize = Math.max(1, Math.ceil(chatTyping.content.length / 420));
    const stepCount = Math.ceil(chatTyping.content.length / chunkSize);
    const typingDurationMs = Math.min(4_500, Math.max(1_400, chatTyping.content.length * 6.5));
    const baseDelay = Math.max(10, Math.round(typingDurationMs / stepCount));
    const nextLength = Math.min(chatTyping.content.length, chatTyping.visibleLength + chunkSize);
    const typedChunk = chatTyping.content.slice(chatTyping.visibleLength, nextLength);
    const delay = /[.!?,;:]\s*$/.test(typedChunk) ? baseDelay + 20 : baseDelay;
    const typeId = window.setTimeout(() => {
      setChatTyping((current) => current?.messageId === chatTyping.messageId
        ? { ...current, visibleLength: nextLength }
        : current);
    }, delay);
    return () => window.clearTimeout(typeId);
  }, [chatTyping]);

  const kurtiMotion: KurtiMotion = chatSending ? "thinking" : chatTyping ? "talking" : "idle";
  const kurtiVideoSource = kurtiMotion === "thinking" ? KURTI_THINKING_VIDEO : KURTI_TALKING_VIDEO;

  useEffect(() => {
    if (!chatOpen) return;
    const video = kurtiVideoRef.current;
    if (!video) return;

    const resetToFirstFrame = () => {
      video.pause();
      try {
        video.currentTime = 0;
      } catch {
        // The first frame is applied again once video metadata is ready.
      }
    };

    if (kurtiMotion === "idle") {
      resetToFirstFrame();
      if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
        video.addEventListener("loadedmetadata", resetToFirstFrame, { once: true });
        return () => video.removeEventListener("loadedmetadata", resetToFirstFrame);
      }
      return;
    }

    const playVideo = () => {
      void video.play().catch(() => {
        // Muted inline playback may wait until the clip has buffered enough.
      });
    };
    if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      playVideo();
      return;
    }
    video.addEventListener("canplay", playVideo, { once: true });
    return () => video.removeEventListener("canplay", playVideo);
  }, [chatOpen, kurtiMotion, kurtiVideoSource]);

  useEffect(() => {
    if (!sliderPressed) {
      sliderDraftPercentRef.current = textScalePercent;
    }
  }, [sliderPressed, textScalePercent]);

  const updateTextScaleFromClientX = useCallback(
    (clientX: number) => {
      const track = sliderTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
      const nextPercent = Math.round((ratio * 50) / 5) * 5;
      sliderDraftPercentRef.current = nextPercent;
      setTextScalePreviewPercent(nextPercent);
    },
    [setTextScalePreviewPercent],
  );

  const onSliderKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      let nextPercent: number | null = null;
      if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
        event.preventDefault();
        nextPercent = textScalePercent - 5;
      }
      if (event.key === "ArrowRight" || event.key === "ArrowUp") {
        event.preventDefault();
        nextPercent = textScalePercent + 5;
      }
      if (event.key === "Home") {
        event.preventDefault();
        nextPercent = 0;
      }
      if (event.key === "End") {
        event.preventDefault();
        nextPercent = 50;
      }

      if (nextPercent !== null) {
        sliderDraftPercentRef.current = nextPercent;
        setTextScalePreviewPercent(nextPercent);
        commitTextScalePreviewPercent(nextPercent);
      }
    },
    [commitTextScalePreviewPercent, setTextScalePreviewPercent, textScalePercent],
  );

  const rows = React.useMemo(() => {
    const mapped = items.map((item, itemIndex) => ({ type: "item" as const, item, itemIndex }));
    const logoutRowIndex = mapped.findIndex((row) => row.item.action === "logout");

    if (logoutRowIndex < 0) {
      return mapped;
    }

    return [
      ...mapped.slice(0, logoutRowIndex),
      ...(enableKurti ? [{ type: "chat" as const }] : []),
      ...(messagesEnabled ? [{ type: "messages" as const }] : []),
      ...(gmBriefings ? [{ type: "briefings" as const }] : []),
      ...(gmActionBriefings ? [{ type: "actionBriefings" as const }] : []),
      { type: "settings" as const },
      ...mapped.slice(logoutRowIndex),
    ];
  }, [enableKurti, items, messagesEnabled, gmBriefings, gmActionBriefings]);

  const collapsedHeight = ITEM_HEIGHT + CARD_PADDING * 2;
  const activeRowIndex = Math.max(
    0,
    rows.findIndex((row) => row.type === "item" && row.itemIndex === activeIndex)
  );
  const expandedHeight = actionBriefingsOpen ? 440 : messagesOpen ? 500 : chatOpen
    ? CHAT_PANEL_HEIGHT
    : settingsOpen
      ? SETTINGS_PANEL_HEIGHT
      : rows.length * ITEM_HEIGHT + CARD_PADDING * 2;

  const clearHold = useCallback(() => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }, []);

  const getIndexFromPoint = useCallback(
    (clientX: number, clientY: number) => {
      if (utilityPanelOpen) return null;
      const container = containerRef.current;
      if (!container) return null;
      const rect = container.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
      // Read the visible rows, including their in-flight animation transforms.
      for (const row of container.querySelectorAll<HTMLElement>("[data-menu-row]")) {
        const bounds = row.getBoundingClientRect();
        if (clientX >= bounds.left && clientX <= bounds.right && clientY >= bounds.top && clientY < bounds.bottom) {
          return Number(row.dataset.menuRow);
        }
      }
      return null;
    },
    [utilityPanelOpen]
  );

  const select = useCallback(
    (rowIndex: number | null) => {
      setHoveredIndex(null);
      isHolding.current = false;

      if (rowIndex === null) {
        setExpanded(false);
        setSettingsOpen(false);
        setChatOpen(false);
        setMessagesOpen(false);
        setActionBriefingsOpen(false);
        return;
      }

      const selectedRow = rows[rowIndex];
      if (!selectedRow) {
        setExpanded(false);
        setSettingsOpen(false);
        setChatOpen(false);
        setMessagesOpen(false);
        setActionBriefingsOpen(false);
        return;
      }

      if (selectedRow.type === "chat") {
        setMessagesOpen(false);
        setExpanded(true);
        setSettingsOpen(false);
        setChatOpen(true);
        return;
      }

      if (selectedRow.type === "messages") {
        setExpanded(true); setSettingsOpen(false); setChatOpen(false); setMessagesOpen(true);
        return;
      }

      if (selectedRow.type === "actionBriefings") {
        setExpanded(true);
        setSettingsOpen(false);
        setChatOpen(false);
        setMessagesOpen(false);
        setActionBriefingsOpen(true);
        return;
      }

      if (selectedRow.type === "briefings") {
        if (gmBriefings?.available || gmBriefings?.error || gmBriefings?.loading) { const rect = containerRef.current?.getBoundingClientRect(); setExpanded(false); if (rect) gmBriefings.onOpen(rect); }
        return;
      }

      if (selectedRow.type === "settings") {
        setMessagesOpen(false);
        setExpanded(true);
        setChatOpen(false);
        setSettingsOpen(true);
        return;
      }

      const selectedItem = selectedRow.item;
      const selectedIndex = selectedRow.itemIndex;
      setExpanded(false);
      setSettingsOpen(false);
      setChatOpen(false);
      setMessagesOpen(false);
      onSelect?.(selectedIndex, selectedItem);

      if (selectedItem.action === "logout") {
        if (!onSelect && typeof onLogout === "function") {
          onLogout();
        }
        return;
      }

      if (selectedIndex !== activeIndex) {
        setActiveIndex(selectedIndex);
      }
    },
    [activeIndex, onLogout, onSelect, rows, gmBriefings]
  );

  // One pointer stream handles mouse, touch and pen. A phone's compatibility
  // mouse/click events must never open or select this menu a second time.
  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (utilityPanelOpen || !event.isPrimary || event.button !== 0 || activePointerId.current !== null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointerId.current = event.pointerId;
    gestureStartedExpanded.current = expanded;
    pressedRowIndex.current = expanded ? getIndexFromPoint(event.clientX, event.clientY) : null;
    isHolding.current = true;
    holdActivated.current = false;
    pointerMoved.current = false;
    pointerStart.current = { x: event.clientX, y: event.clientY };
    clearHold();
    if (!expanded) {
      holdTimer.current = setTimeout(() => {
        if (isHolding.current) {
          holdActivated.current = true;
          setExpanded(true);
        }
      }, HOLD_DELAY);
    }
  }, [clearHold, expanded, getIndexFromPoint, utilityPanelOpen]);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== event.pointerId || !isHolding.current) return;
    const start = pointerStart.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_MOVE_TOLERANCE) {
      pointerMoved.current = true;
    }
    if (gestureStartedExpanded.current || holdActivated.current) {
      setHoveredIndex(getIndexFromPoint(event.clientX, event.clientY));
    }
  }, [getIndexFromPoint]);

  const onPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== event.pointerId || !isHolding.current) return;
    event.preventDefault();
    clearHold();
    const startedExpanded = gestureStartedExpanded.current;
    const moved = pointerMoved.current;
    const held = holdActivated.current;
    const releasedIndex = getIndexFromPoint(event.clientX, event.clientY);
    // For a tap, keep the row that was pressed even while the menu animates.
    const index = startedExpanded && !moved && releasedIndex !== null ? pressedRowIndex.current : releasedIndex;
    // Clear ownership before capture is released or navigation unmounts us.
    activePointerId.current = null;
    isHolding.current = false;
    pointerStart.current = null;
    setHoveredIndex(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!startedExpanded && !moved) {
      // A stationary hold opens the menu; it must not select whichever row
      // happened to animate underneath the finger (including Logout).
      if (enableClickToggle || held) setExpanded(true);
      else select(activeRowIndex);
      return;
    }
    if (!startedExpanded && !held) return;
    select(index);
  }, [activeRowIndex, clearHold, enableClickToggle, getIndexFromPoint, select]);

  const onPointerCancel = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== event.pointerId) return;
    activePointerId.current = null;
    clearHold();
    isHolding.current = false;
    holdActivated.current = false;
    pointerMoved.current = false;
    pointerStart.current = null;
    select(null);
  }, [clearHold, select]);

  useEffect(() => clearHold, [clearHold]);

  const displayIndex = expanded && hoveredIndex !== null ? hoveredIndex : activeRowIndex;
  const renderedChatMessages = chatMessages.length > 0 ? chatMessages : [KURTI_WELCOME_MESSAGE];
  const chatInteractionLocked = chatLoading || chatSending || Boolean(chatTyping);
  const canSubmitKurtiMessage = Boolean(chatInput.trim()) && !chatInteractionLocked && chatConfigured;
  const submitKurtiMessage = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = chatInput.trim();
    if (!text || chatLoading || chatSending || chatTyping || !chatConfigured) return;
    const optimisticId = `user-pending-${Date.now()}`;
    setChatMessages((current) => [
      ...current,
      {
        id: optimisticId,
        role: "user",
        content: chatInput,
        createdAt: new Date().toISOString(),
        expiresAt: "",
      },
    ]);
    setChatInput("");
    setChatSending(true);
    setChatError(null);
    try {
      const payload = await sendGmKurtiMessage(text, kurtiWorkspace);
      const nextMessages = payload.messages ?? [];
      const assistantMessage = payload.assistantMessage
        ?? [...nextMessages].reverse().find((message) => message.role === "assistant" && message.content.trim());
      setChatMessages(nextMessages);
      setChatExpiresAt(payload.expiresAt);
      if (assistantMessage?.content) {
        setChatTyping({
          messageId: assistantMessage.id,
          content: assistantMessage.content,
          visibleLength: 0,
        });
      }
    } catch (error) {
      setChatMessages((current) => current.filter((message) => message.id !== optimisticId));
      setChatInput(text);
      setChatError(error instanceof Error ? error.message : "Kurti konnte nicht antworten.");
    } finally {
      setChatSending(false);
    }
  }, [chatConfigured, chatInput, chatLoading, chatSending, chatTyping, kurtiWorkspace]);

  return (
    <>
      {messagesOpen || actionBriefingsOpen ? <button type="button" tabIndex={-1} aria-label={actionBriefingsOpen?"Aktionsbriefings schließen":"Nachrichten schließen"}
        onClick={() => { select(null); containerRef.current?.focus({ preventScroll: true }); }}
        className="pointer-events-auto fixed inset-0 -z-10 cursor-default bg-black/10" /> : null}
      {settingsOpen && (
        <div
          data-gm-text-scale-ignore="true"
          aria-hidden="true"
          style={{
            position: "fixed",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            width: 86,
            minHeight: 178,
            borderRadius: 22,
            border: "1px solid rgba(15,23,42,0.08)",
            background: "rgba(255,255,255,0.32)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.72), 0 22px 70px rgba(15,23,42,0.08)",
            backdropFilter: "blur(10px)",
            WebkitBackdropFilter: "blur(10px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 45,
          }}
        >
          <div style={{ display: "grid", placeItems: "center", gap: 0, lineHeight: 0.82 }}>
            {[8, 10, 12, 15, 18, 22, 27].map((size, index) => (
              <span
                key={size}
                style={{
                  fontSize: `${size * (1 + (textScalePercent * TEXT_SCALE_EFFECTIVE_FACTOR) / 100)}px`,
                  fontWeight: 900,
                  letterSpacing: 0,
                  color: `rgba(15,23,42,${0.12 + index * 0.075})`,
                  transition: "font-size 260ms cubic-bezier(0.32,0.72,0,1), color 220ms ease",
                }}
              >
                A
              </span>
            ))}
          </div>
        </div>
      )}

      <div
        className="relative mx-auto px-6"
        style={{
          maxWidth: chatOpen ? kurtiMaxWidth : 420,
          transition: "max-width 480ms cubic-bezier(0.32,0.72,0,1)",
        }}
      >
      <div
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
        data-menu-expanded={expanded}
        data-sm-messages-menu={smMessages ? true : undefined}
        data-gm-briefings-menu={gmBriefings ? true : undefined}
        role={smMessages || gmBriefings ? actionBriefingsOpen ? "dialog" : messagesOpen ? "dialog" : expanded ? "navigation" : "button" : undefined}
        tabIndex={smMessages || gmBriefings ? 0 : undefined}
        aria-label={smMessages || gmBriefings ? actionBriefingsOpen ? "GM Aktionsbriefings" : messagesOpen ? "SM Nachrichten" : expanded ? (gmBriefings ? "GM Navigation" : "SM Navigation") : `${items[activeIndex]?.label ?? "Home"} Menü${(smMessages?.unreadCount ?? ((gmBriefings?.unreadCount ?? 0) + (gmActionBriefings?.unreadCount ?? 0))) ? `, ${smMessages?.unreadCount ?? ((gmBriefings?.unreadCount ?? 0) + (gmActionBriefings?.unreadCount ?? 0))} ungelesen` : ""}` : undefined}
        aria-modal={actionBriefingsOpen || (smMessages && messagesOpen) ? true : undefined}
        aria-expanded={(smMessages || gmBriefings) && !expanded && !utilityPanelOpen ? false : undefined}
        onKeyDown={smMessages || gmBriefings ? event => {
          if (event.key === "Escape") {
            event.preventDefault(); event.stopPropagation(); select(null); containerRef.current?.focus({ preventScroll: true }); return;
          }
          if ((messagesOpen || actionBriefingsOpen) && event.key === "Tab") {
            const controls = Array.from(containerRef.current?.querySelectorAll<HTMLElement>(actionBriefingsOpen?"[data-gm-action-briefings-panel] button:not([disabled])":"[data-sm-messages-panel] button:not([disabled]), [data-sm-messages-panel] a[href], [data-sm-messages-panel] input:not([disabled])") ?? []);
            const first = controls[0], last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus({ preventScroll: true }); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus({ preventScroll: true }); }
            return;
          }
          if (utilityPanelOpen || event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpanded(true); }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); setExpanded(true);
            const index = event.key === "ArrowDown" ? 0 : rows.length - 1;
            window.requestAnimationFrame(() => containerRef.current?.querySelector<HTMLElement>(`[data-menu-row="${index}"]`)?.focus({ preventScroll: true }));
          }
        } : undefined}
        className={cn(
          "gm-menu-scrollbars-hidden pointer-events-auto relative w-full overflow-hidden select-none",
          "transition-all duration-[480ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
        )}
        style={{
          height: expanded ? expandedHeight : collapsedHeight,
          overflow: utilityPanelOpen ? "clip" : undefined,
          ...(actionBriefingsOpen?{maxHeight:"calc(100dvh - 90px)"}:messagesOpen
            ? { maxHeight: "calc(100dvh - var(--sm-menu-reserved-space, 80px))" }
            : smMessages && chatOpen
              ? { maxHeight: "var(--sm-menu-chat-max-height, none)" }
              : {}),
          borderRadius: 14,
          backgroundColor: "#ffffff",
          border: "1px solid rgba(0,0,0,0.08)",
          boxShadow: expanded
            ? "0 6px 24px rgba(0,0,0,0.06)"
            : "0 1px 3px rgba(0,0,0,0.03)",
          touchAction: utilityPanelOpen ? "pan-y" : "none",
          overscrollBehavior: expanded ? "contain" : "auto",
        }}
      >
        <div
          className="transition-transform duration-[480ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{
            width: "200%",
            height: "100%",
            display: "flex",
            transform: utilityPanelOpen
              ? "translateX(-50%)"
              : expanded
                ? "translateX(0) translateY(0)"
                : `translateX(0) translateY(-${activeRowIndex * ITEM_HEIGHT}px)`,
          }}
        >
          <div inert={(smMessages || gmBriefings) && utilityPanelOpen ? true : undefined} style={{ width: "50%", ...(smMessages || gmBriefings ? { flex: "0 0 50%", minWidth: 0 } : {}), paddingTop: CARD_PADDING, paddingBottom: CARD_PADDING }}>
            {rows.map((row, i) => {
              const item =
                row.type === "chat"
                  ? {
                      label: "Frag Kurti...",
                      icon: <MessageCircle size={11} strokeWidth={1.8} />,
                      tone: "default" as const,
                      action: undefined,
                    }
                  : row.type === "messages"
                  ? { label: "Nachrichten", icon: <Mail size={11} strokeWidth={1.8} />, tone: "default" as const, action: undefined }
                  : row.type === "briefings"
                  ? { label: gmBriefings?.loading ? "Wochenschwerpunkte laden …" : gmBriefings?.error ? "Wochenschwerpunkte · erneut laden" : "Wochenschwerpunkte", icon: <BookOpen size={11} strokeWidth={1.8} />, tone: "default" as const, action: undefined }
                  : row.type === "actionBriefings"
                  ? { label: "Aktionsbriefings", icon: <FileText size={11} strokeWidth={1.8} />, tone: "default" as const, action: undefined }
                  : row.type === "settings"
                  ? {
                      label: "Einstellungen",
                      icon: <SlidersHorizontal size={11} strokeWidth={1.8} />,
                      tone: "default" as const,
                      action: undefined,
                    }
                  : row.item;
              const isSelected = i === displayIndex;
              const isKurti = row.type === "chat";
              const isFeaturedKurti = isKurti && featureKurti;
              const isHighlighted = isSelected || isFeaturedKurti;
              const isDanger = item.tone === "danger" || item.action === "logout";
              const Row = (smMessages || gmBriefings) && expanded ? "button" : "div";
              const count = row.type === "actionBriefings" ? gmActionBriefings?.unreadCount : smMessages?.unreadCount ?? (expanded ? gmBriefings?.unreadCount : (gmBriefings?.unreadCount ?? 0) + (gmActionBriefings?.unreadCount ?? 0));
              const showUnread = Boolean(count) && (row.type === "messages" || row.type === "briefings" || row.type === "actionBriefings" || (!expanded && i === activeRowIndex));
              const briefingDisabled = row.type === "briefings" && !gmBriefings?.available && !gmBriefings?.error && !gmBriefings?.loading;
              const dangerSoftBackground =
                "linear-gradient(180deg, rgba(254,242,242,0.96), rgba(254,226,226,0.94))";
              const dangerSoftShadow =
                "inset 0 1px 0 rgba(255,255,255,0.7), 0 0 0 1px rgba(220,38,38,0.16), 0 1px 4px rgba(185,28,28,0.1)";

              return (
                <Row
                  key={row.type === "chat" ? "gm-kurti-chat" : row.type === "settings" ? "gm-text-settings" : item.label}
                  data-menu-row={i}
                  type={Row === "button" ? "button" : undefined}
                  aria-disabled={briefingDisabled || undefined}
                  title={briefingDisabled ? gmBriefings?.loading ? "Wird geladen" : "Derzeit keine Wochenschwerpunkte" : undefined}
                  tabIndex={smMessages || gmBriefings ? expanded && !utilityPanelOpen ? 0 : -1 : undefined}
                  aria-label={smMessages || gmBriefings ? row.type === "messages" ? `Nachrichten${smMessages?.unreadCount ? `, ${smMessages.unreadCount} ungelesen` : ""}` : briefingDisabled ? `${item.label}, derzeit keine Wochenschwerpunkte` : item.label : undefined}
                  aria-hidden={(smMessages || gmBriefings) && (!expanded && i !== activeRowIndex || utilityPanelOpen) ? true : undefined}
                  onClick={smMessages || gmBriefings ? event => { if (event.detail === 0) select(i); } : undefined}
                  className={cn(
                    "relative grid cursor-pointer items-center",
                    "transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
                  )}
                  style={{
                    opacity: briefingDisabled ? .45 : 1,
                    height: ITEM_HEIGHT,
                    ...(smMessages || gmBriefings ? { width: "calc(100% - 10px)" } : {}),
                    borderRadius: 10,
                    marginLeft: CARD_PADDING,
                    marginRight: CARD_PADDING,
                    gridTemplateColumns: "1fr auto 8px auto 1fr",
                    backgroundColor: isHighlighted ? undefined : "transparent",
                    background: isFeaturedKurti
                      ? "linear-gradient(135deg, rgba(239,68,68,0.13) 0%, rgba(220,38,38,0.075) 54%, rgba(185,28,28,0.1) 100%)"
                      : isSelected
                      ? "linear-gradient(to bottom, #DC2626, #e84040)"
                      : isDanger
                        ? dangerSoftBackground
                        : undefined,
                    boxShadow: isFeaturedKurti
                      ? "inset 0 1px 0.8px rgba(255,255,255,0.58), 0 0 0 1px rgba(220,38,38,0.14), 0 2px 7px rgba(185,28,28,0.065)"
                      : isSelected
                        ? "inset 0 1px 0.6px rgba(255,255,255,0.33), inset 0 -1px 0 rgba(255,255,255,0.15), 0 0 0 1px #c42020, 0 1px 6px rgba(180,20,20,0.14)"
                      : isDanger
                        ? dangerSoftShadow
                        : undefined,
                  }}
                >
                  <span style={{ gridColumn: 1 }} />
                  <span
                    className="transition-colors duration-200"
                    style={{
                      gridColumn: 2,
                      color: isFeaturedKurti ? "#b91c1c" : isSelected ? "#ffffff" : isDanger ? "#b91c1c" : "rgba(0,0,0,0.3)",
                    }}
                  >
                    {item.icon}
                  </span>
                  <span style={{ gridColumn: 3 }} />
                  <span
                    className={cn(
                      "text-[11px] tracking-[-0.01em] transition-colors duration-200 whitespace-nowrap",
                      isHighlighted ? "font-semibold" : "font-normal"
                    )}
                    style={{
                      gridColumn: 4,
                      color: isFeaturedKurti ? "#991b1b" : isSelected ? "#ffffff" : isDanger ? "#b91c1c" : "rgba(0,0,0,0.45)",
                    }}
                  >
                    {item.label}
                  </span>
                  {isFeaturedKurti ? (
                    <span
                      style={{
                        position: "absolute",
                        right: 9,
                        top: "50%",
                        transform: "translateY(-50%)",
                        height: 15,
                        padding: "0 6px",
                        borderRadius: 999,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#b91c1c",
                        background: "rgba(220,38,38,0.075)",
                        border: "1px solid rgba(220,38,38,0.14)",
                        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.5)",
                        fontSize: 6.5,
                        lineHeight: 1,
                        fontWeight: 900,
                        letterSpacing: "0.09em",
                      }}
                    >
                      NEU
                    </span>
                  ) : null}
                  {showUnread ? <span aria-hidden="true" className="absolute right-2 top-1/2 grid h-4 min-w-4 -translate-y-1/2 place-items-center rounded-full bg-red-50 px-1 text-[8px] font-semibold text-red-700">{count! > 99 ? "99+" : count}</span> : null}
                </Row>
              );
            })}
          </div>

          <div
            inert={(smMessages || gmBriefings) && !utilityPanelOpen ? true : undefined}
            onPointerDown={(event) => event.stopPropagation()}
            style={{
              width: "50%",
              ...(smMessages || gmBriefings ? { flex: "0 0 50%", minWidth: 0 } : {}),
              height: "100%",
              boxSizing: "border-box",
              padding: "10px 12px 11px",
              fontFamily: "var(--font-inter), Inter, system-ui, sans-serif",
            }}
          >
            {actionBriefingsOpen && gmActionBriefings ? gmActionBriefings.render(() => {
              setActionBriefingsOpen(false);
              window.requestAnimationFrame(() => containerRef.current
                ?.querySelector<HTMLButtonElement>(`[data-menu-row="${rows.findIndex(row => row.type === "actionBriefings")}"]`)
                ?.focus({ preventScroll: true }));
            }) : messagesOpen && smMessages ? (
              <div data-sm-messages-panel className="flex h-full min-h-0 min-w-0 flex-col">
                <header className="flex shrink-0 items-center gap-2 border-b border-black/[.05] pb-2">
                  <button type="button" data-sm-inbox-back aria-label="Zurück zum Home Menü"
                    onClick={() => {
                      setMessagesOpen(false);
                      window.requestAnimationFrame(() => containerRef.current?.querySelector<HTMLButtonElement>(`[data-menu-row="${rows.findIndex(row => row.type === "messages")}"]`)?.focus({ preventScroll: true }));
                    }} className="grid h-7 w-7 place-items-center rounded-lg border border-black/[.06] bg-gray-50 text-gray-500"><ChevronLeft size={14} /></button>
                  <Mail size={13} className="text-red-600" /><div><h2 className="text-[12px] font-semibold text-gray-800">Nachrichten</h2>
                    <p aria-live="polite" className="mt-0.5 text-[8px] text-gray-400">{smMessages.unreadCount === null ? "Nachrichtenstand wird geladen" : smMessages.unreadCount ? `${smMessages.unreadCount} ungelesen` : "Alles gelesen"}</p>
                  </div>
                </header>
                <div className="min-h-0 min-w-0 flex-1">{smMessages.panel}</div>
              </div>
            ) : chatOpen ? (
              <div style={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0, position: "relative", isolation: "isolate", overflow: "clip" }}>
                <video
                  ref={kurtiVideoRef}
                  src={kurtiVideoSource}
                  muted
                  loop
                  playsInline
                  preload="auto"
                  autoPlay={kurtiMotion !== "idle"}
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    zIndex: 0,
                    top: 66,
                    left: "50%",
                    width: 360,
                    height: 430,
                    transform: "translateX(-50%)",
                    objectFit: "contain",
                    pointerEvents: "none",
                    userSelect: "none",
                    opacity: kurtiMotion === "idle" ? 0.1 : 0.16,
                    filter: "saturate(0.86) contrast(0.96)",
                    transition: "opacity 260ms ease",
                  }}
                />
                <div
                  style={{
                    position: "relative",
                    zIndex: 2,
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    paddingBottom: 9,
                    borderBottom: "1px solid rgba(15,23,42,0.07)",
                  }}
                >
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setChatOpen(false);
                    }}
                    style={{
                      width: 26,
                      height: 26,
                      flex: "0 0 26px",
                      borderRadius: 9,
                      border: "1px solid rgba(15,23,42,0.08)",
                      background: "rgba(248,250,252,0.96)",
                      color: "rgba(15,23,42,0.58)",
                      display: "grid",
                      placeItems: "center",
                      boxShadow: "0 3px 8px rgba(15,23,42,0.05)",
                      cursor: "pointer",
                    }}
                    aria-label="Frag Kurti schließen"
                  >
                    <ChevronLeft size={15} strokeWidth={2.3} />
                  </button>
                  <div
                    style={{
                      width: 29,
                      height: 29,
                      flex: "0 0 29px",
                      borderRadius: 10,
                      display: "grid",
                      placeItems: "center",
                      color: "#dc2626",
                      background: "rgba(254,242,242,0.92)",
                      border: "1px solid rgba(220,38,38,0.12)",
                    }}
                  >
                    <MessageCircle size={14} strokeWidth={2.1} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, lineHeight: 1.1, fontWeight: 850, color: "#111827" }}>
                      <span>Frag Kurti...</span> <KurtiAiLabel />
                    </div>
                    <div
                      style={{
                        marginTop: 3,
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        color: "rgba(15,23,42,0.42)",
                        fontSize: 8,
                        fontWeight: 700,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{ width: 5, height: 5, borderRadius: 999, background: "#22a06b" }}
                      />
                      Dein Spark Assistent
                    </div>
                  </div>
                  <KurtiInformation workspace={kurtiWorkspace} />
                </div>

                <div
                  ref={chatMessagesRef}
                  className="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  style={{
                    position: "relative",
                    zIndex: 2,
                    flex: 1,
                    minHeight: 0,
                    overflowY: "auto",
                    overflowX: "hidden",
                    padding: "10px 1px 9px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 7,
                    overscrollBehavior: "contain",
                  }}
                >
                  {chatLoading ? (
                    <div
                      aria-label="Kurti lädt"
                      style={{
                        width: "fit-content",
                        minWidth: 54,
                        height: 30,
                        flex: "0 0 30px",
                        alignSelf: "flex-start",
                        boxSizing: "border-box",
                        padding: "0 12px",
                        borderRadius: "13px 13px 13px 5px",
                        background: "linear-gradient(180deg, rgba(255,255,255,0.78), rgba(248,250,252,0.58))",
                        border: "1px solid rgba(220,38,38,0.13)",
                        boxShadow: "0 4px 12px rgba(15,23,42,0.055), inset 0 1px 0 rgba(255,255,255,0.72)",
                        backdropFilter: "blur(3px)",
                        WebkitBackdropFilter: "blur(3px)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                      }}
                    >
                      {[0, 1, 2].map((index) => (
                        <span
                          key={index}
                          className="gm-kurti-loading-dot"
                          style={{ animationDelay: `${index * 140}ms` }}
                        />
                      ))}
                    </div>
                  ) : renderedChatMessages.map((message) => {
                    const isUser = message.role === "user";
                    const isTypingMessage = !isUser && chatTyping?.messageId === message.id;
                    const visibleContent = isTypingMessage
                      ? chatTyping.content.slice(0, chatTyping.visibleLength)
                      : message.content;
                    return (
                      <div
                        key={message.id}
                        aria-label={isTypingMessage ? message.content : undefined}
                        style={{
                          maxWidth: "82%",
                          alignSelf: isUser ? "flex-end" : "flex-start",
                          borderRadius: isUser ? "12px 12px 4px 12px" : "12px 12px 12px 4px",
                          padding: "7px 9px",
                          color: isUser ? "#ffffff" : "rgba(15,23,42,0.84)",
                          background: isUser ? "rgba(220,38,38,0.72)" : "rgba(248,250,252,0.46)",
                          border: isUser ? "1px solid rgba(185,28,28,0.24)" : "1px solid rgba(15,23,42,0.08)",
                          boxShadow: isUser
                            ? "0 4px 11px rgba(185,28,28,0.12)"
                            : "0 3px 10px rgba(15,23,42,0.035)",
                          backdropFilter: "blur(1.5px)",
                          WebkitBackdropFilter: "blur(1.5px)",
                          fontSize: 10.75,
                          fontWeight: 600,
                          lineHeight: 1.5,
                          letterSpacing: 0,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                          wordBreak: "break-word",
                        }}
                      >
                        {isUser ? visibleContent : <KurtiMarkdown content={visibleContent} isTyping={isTypingMessage} />}
                      </div>
                    );
                  })}
                  {chatSending && (
                    <div
                      aria-label="Kurti schreibt"
                      style={{
                        width: "fit-content",
                        minWidth: 54,
                        height: 30,
                        flex: "0 0 30px",
                        alignSelf: "flex-start",
                        boxSizing: "border-box",
                        padding: "0 12px",
                        marginTop: 1,
                        borderRadius: "13px 13px 13px 5px",
                        background: "linear-gradient(180deg, rgba(255,255,255,0.78), rgba(248,250,252,0.58))",
                        border: "1px solid rgba(220,38,38,0.13)",
                        boxShadow: "0 4px 12px rgba(15,23,42,0.055), inset 0 1px 0 rgba(255,255,255,0.72)",
                        backdropFilter: "blur(3px)",
                        WebkitBackdropFilter: "blur(3px)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                      }}
                    >
                      {[0, 1, 2].map((index) => (
                        <span
                          key={index}
                          className="gm-kurti-loading-dot"
                          style={{ animationDelay: `${index * 140}ms` }}
                        />
                      ))}
                    </div>
                  )}
                  {!chatConfigured && !chatLoading && (
                    <div
                      style={{
                        alignSelf: "stretch",
                        padding: "8px 9px",
                        borderRadius: 10,
                        color: "rgba(127,29,29,0.78)",
                        background: "rgba(254,242,242,0.82)",
                        border: "1px solid rgba(220,38,38,0.1)",
                        fontSize: 8.5,
                        fontWeight: 650,
                        lineHeight: 1.4,
                      }}
                    >
                      Kurti wird gerade eingerichtet. Der Chat ist verfügbar, sobald der API-Zugang hinterlegt ist.
                    </div>
                  )}
                  {chatError && (
                    <div
                      role="alert"
                      style={{
                        alignSelf: "stretch",
                        padding: "8px 9px",
                        borderRadius: 10,
                        color: "rgba(127,29,29,0.82)",
                        background: "rgba(254,242,242,0.82)",
                        border: "1px solid rgba(220,38,38,0.1)",
                        fontSize: 8.5,
                        fontWeight: 650,
                        lineHeight: 1.4,
                      }}
                    >
                      {chatError}
                    </div>
                  )}
                </div>

                <KurtiInputNotice />
                <form
                  onSubmit={submitKurtiMessage}
                  style={{
                    position: "relative",
                    zIndex: 2,
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    padding: 4,
                    borderRadius: 12,
                    border: "1px solid rgba(15,23,42,0.09)",
                    background: "rgba(248,250,252,0.9)",
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.85), 0 4px 12px rgba(15,23,42,0.035)",
                  }}
                >
                  <input
                    value={chatInput}
                    onChange={event => setChatInput(event.target.value)}
                    maxLength={1500}
                    disabled={chatInteractionLocked || !chatConfigured}
                    placeholder="Frag Kurti..."
                    aria-label="Nachricht an Kurti"
                    style={{
                      minWidth: 0,
                      flex: 1,
                      height: 29,
                      border: 0,
                      outline: 0,
                      padding: "0 7px",
                      background: "transparent",
                      color: "#111827",
                      fontFamily: "inherit",
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!canSubmitKurtiMessage}
                    aria-label="Nachricht senden"
                    style={{
                      width: 29,
                      height: 29,
                      flex: "0 0 29px",
                      borderRadius: 9,
                      border: "1px solid rgba(185,28,28,0.24)",
                      display: "grid",
                      placeItems: "center",
                      color: "#ffffff",
                      background: canSubmitKurtiMessage ? "#dc2626" : "rgba(220,38,38,0.3)",
                      boxShadow: canSubmitKurtiMessage ? "0 4px 10px rgba(185,28,28,0.16)" : "none",
                      cursor: canSubmitKurtiMessage ? "pointer" : "default",
                      transition: "background 160ms ease, box-shadow 160ms ease, transform 160ms ease",
                    }}
                  >
                    <SendHorizontal size={13} strokeWidth={2.2} />
                  </button>
                </form>
              </div>
            ) : (
              <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  resetTextScalePreviewPercent();
                  setSettingsOpen(false);
                }}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 9,
                  border: "1px solid rgba(15,23,42,0.08)",
                  background: "rgba(248,250,252,0.96)",
                  color: "rgba(15,23,42,0.58)",
                  display: "grid",
                  placeItems: "center",
                  boxShadow: "0 3px 8px rgba(15,23,42,0.05)",
                  cursor: "pointer",
                }}
                aria-label="Einstellungen schließen"
              >
                <ChevronLeft size={15} strokeWidth={2.3} />
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    color: "rgba(15,23,42,0.52)",
                    fontSize: 8,
                    fontWeight: 900,
                    letterSpacing: 0.8,
                    textTransform: "uppercase",
                  }}
                >
                  Textgröße
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    color: "#111827",
                    fontSize: 12,
                    fontWeight: 900,
                    lineHeight: 1.15,
                  }}
                >
                  <Type size={13} strokeWidth={2.4} />
                  {textScalePercent > 0 ? `+${textScalePercent}%` : "Normal"}
                </div>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={50}
              step={5}
              value={textScalePercent}
              onChange={(event) => {
                const nextPercent = Number(event.target.value);
                sliderDraftPercentRef.current = nextPercent;
                setTextScalePreviewPercent(nextPercent);
                commitTextScalePreviewPercent(nextPercent);
              }}
              aria-label="Textgröße"
              style={{
                width: "100%",
                display: "none",
                marginTop: 13,
                accentColor: "#dc2626",
                cursor: "pointer",
              }}
            />
            <div
              ref={sliderTrackRef}
              role="slider"
              tabIndex={0}
              aria-label="Textgröße"
              aria-valuemin={0}
              aria-valuemax={50}
              aria-valuenow={textScalePercent}
              onKeyDown={onSliderKeyDown}
              onPointerDown={(event) => {
                event.stopPropagation();
                event.currentTarget.setPointerCapture(event.pointerId);
                setSliderPressed(true);
                updateTextScaleFromClientX(event.clientX);
              }}
              onPointerMove={(event) => {
                if (!sliderPressed) return;
                event.stopPropagation();
                updateTextScaleFromClientX(event.clientX);
              }}
              onPointerUp={(event) => {
                event.stopPropagation();
                commitTextScalePreviewPercent(sliderDraftPercentRef.current);
                setSliderPressed(false);
              }}
              onPointerCancel={() => {
                resetTextScalePreviewPercent();
                sliderDraftPercentRef.current = textScalePercent;
                setSliderPressed(false);
              }}
              style={{
                position: "relative",
                height: 24,
                marginTop: 10,
                cursor: "pointer",
                touchAction: "none",
                outline: "none",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: "50%",
                  height: 5,
                  borderRadius: 999,
                  transform: "translateY(-50%)",
                  background: "linear-gradient(90deg, rgba(15,23,42,0.09), rgba(15,23,42,0.045))",
                  boxShadow: "inset 0 1px 2px rgba(15,23,42,0.08)",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: "50%",
                  width: `${textScaleProgress}%`,
                  height: 5,
                  borderRadius: 999,
                  transform: "translateY(-50%)",
                  background: "linear-gradient(90deg, rgba(248,113,113,0.78), rgba(220,38,38,0.94))",
                  boxShadow: "0 4px 14px rgba(220,38,38,0.18)",
                  transition: sliderPressed ? "none" : "width 260ms cubic-bezier(0.32,0.72,0,1)",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: `${textScaleProgress}%`,
                  top: "50%",
                  width: 18,
                  height: 18,
                  borderRadius: 999,
                  transform: `translate(-50%, -50%) scale(${sliderPressed ? 1.16 : 1})`,
                  background: "#ffffff",
                  border: "1px solid rgba(220,38,38,0.48)",
                  boxShadow: sliderPressed
                    ? "0 8px 20px rgba(220,38,38,0.24), 0 0 0 5px rgba(220,38,38,0.08)"
                    : "0 5px 14px rgba(15,23,42,0.13), 0 0 0 3px rgba(220,38,38,0.05)",
                  transition: sliderPressed
                    ? "transform 120ms ease, box-shadow 120ms ease"
                    : "left 260ms cubic-bezier(0.32,0.72,0,1), transform 220ms ease, box-shadow 220ms ease",
                }}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                color: "rgba(15,23,42,0.42)",
                fontSize: 9,
                fontWeight: 800,
                marginTop: 2,
              }}
            >
              <span>Normal</span>
              <span>+50%</span>
            </div>
              </>
            )}
          </div>
        </div>
      </div>
      {typeof onLogout === "function" && (
        <button
          type="button"
          onClick={onLogout}
          className="pointer-events-auto mt-2 w-full"
          style={{
            height: 34,
            borderRadius: 12,
            border: "1px solid rgba(220,38,38,0.18)",
            backgroundColor: "rgba(220,38,38,0.06)",
            color: "#b91c1c",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.01em",
            transition: "all 0.15s ease",
            cursor: "pointer",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(220,38,38,0.1)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(220,38,38,0.06)";
          }}
        >
          <LogOut size={12} strokeWidth={1.9} />
          Logout
        </button>
      )}
      </div>
      <style jsx>{`
        .gm-menu-scrollbars-hidden,
        .gm-menu-scrollbars-hidden * {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }

        .gm-menu-scrollbars-hidden::-webkit-scrollbar,
        .gm-menu-scrollbars-hidden *::-webkit-scrollbar {
          width: 0;
          height: 0;
          display: none;
        }

        .gm-kurti-loading-dot {
          display: block;
          width: 5px;
          height: 5px;
          flex: 0 0 5px;
          border-radius: 999px;
          background: #dc2626;
          box-shadow: 0 0 0 1px rgba(185,28,28,0.08);
          animation: gm-kurti-dot 920ms cubic-bezier(0.4,0,0.2,1) infinite;
        }

        @keyframes gm-kurti-dot {
          0%, 60%, 100% {
            opacity: 0.28;
            transform: translateY(0) scale(0.74);
          }
          30% {
            opacity: 1;
            transform: translateY(-2px) scale(1);
          }
        }

      `}</style>
      <style jsx global>{`
        .gm-kurti-markdown {
          min-width: 0;
          white-space: normal;
        }

        .gm-kurti-markdown > :first-child {
          margin-top: 0;
        }

        .gm-kurti-markdown > :last-child {
          margin-bottom: 0;
        }

        .gm-kurti-markdown--typing > :last-child:not(ul):not(ol):not(blockquote):not(pre)::after,
        .gm-kurti-markdown--typing > :last-child:is(ul, ol) > li:last-child:not(:has(> p))::after,
        .gm-kurti-markdown--typing > :last-child:is(ul, ol) > li:last-child > p:last-child::after,
        .gm-kurti-markdown--typing > blockquote:last-child > :last-child::after,
        .gm-kurti-markdown--typing > pre:last-child code::after {
          content: "";
          display: inline-block;
          width: 1px;
          height: 0.92em;
          margin-left: 2px;
          border-radius: 999px;
          vertical-align: -0.06em;
          background: rgba(15,23,42,0.5);
          animation: gm-kurti-inline-cursor 640ms steps(1, end) infinite;
        }

        @keyframes gm-kurti-inline-cursor {
          0%, 48% { opacity: 1; }
          49%, 100% { opacity: 0; }
        }

        .gm-kurti-markdown p {
          margin: 0 0 0.58em;
        }

        .gm-kurti-markdown strong {
          font-weight: 850;
          color: rgba(15,23,42,0.94);
        }

        .gm-kurti-markdown em {
          font-style: italic;
        }

        .gm-kurti-markdown h1,
        .gm-kurti-markdown h2,
        .gm-kurti-markdown h3,
        .gm-kurti-markdown h4 {
          margin: 0.8em 0 0.38em;
          color: rgba(15,23,42,0.94);
          font-weight: 850;
          line-height: 1.25;
          letter-spacing: -0.015em;
        }

        .gm-kurti-markdown h1 { font-size: 1.28em; }
        .gm-kurti-markdown h2 { font-size: 1.18em; }
        .gm-kurti-markdown h3 { font-size: 1.1em; }
        .gm-kurti-markdown h4 { font-size: 1.02em; }

        .gm-kurti-markdown ul,
        .gm-kurti-markdown ol {
          margin: 0.35em 0 0.62em;
          padding-left: 1.55em;
        }

        .gm-kurti-markdown li {
          margin: 0.16em 0;
          padding-left: 0.08em;
        }

        .gm-kurti-markdown li > p {
          margin-bottom: 0.25em;
        }

        .gm-kurti-markdown blockquote {
          margin: 0.55em 0;
          padding: 0.3em 0 0.3em 0.72em;
          border-left: 2px solid rgba(220,38,38,0.42);
          color: rgba(15,23,42,0.62);
        }

        .gm-kurti-markdown a {
          color: #b91c1c;
          font-weight: 700;
          text-decoration: underline;
          text-decoration-color: rgba(185,28,28,0.3);
          text-underline-offset: 2px;
        }

        .gm-kurti-markdown hr {
          height: 1px;
          margin: 0.72em 0;
          border: 0;
          background: rgba(15,23,42,0.11);
        }

        .gm-kurti-markdown pre {
          max-width: 100%;
          margin: 0.55em 0;
          padding: 0.7em 0.8em;
          overflow-x: auto;
          border: 1px solid rgba(15,23,42,0.09);
          border-radius: 8px;
          background: rgba(15,23,42,0.055);
          white-space: pre;
        }

        .gm-kurti-markdown code {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 0.9em;
        }

        .gm-kurti-markdown :not(pre) > code {
          padding: 0.12em 0.32em;
          border: 1px solid rgba(15,23,42,0.08);
          border-radius: 4px;
          background: rgba(15,23,42,0.055);
          color: #7f1d1d;
        }

        .gm-kurti-table-wrap {
          max-width: 100%;
          margin: 0.55em 0;
          overflow-x: auto;
          border: 1px solid rgba(15,23,42,0.09);
          border-radius: 8px;
        }

        .gm-kurti-markdown table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.92em;
        }

        .gm-kurti-markdown th,
        .gm-kurti-markdown td {
          padding: 0.42em 0.52em;
          border-right: 1px solid rgba(15,23,42,0.08);
          border-bottom: 1px solid rgba(15,23,42,0.08);
          text-align: left;
          vertical-align: top;
        }

        .gm-kurti-markdown th {
          background: rgba(15,23,42,0.045);
          font-weight: 800;
        }

        .gm-kurti-markdown tr:last-child td {
          border-bottom: 0;
        }

        .gm-kurti-markdown th:last-child,
        .gm-kurti-markdown td:last-child {
          border-right: 0;
        }

        .gm-kurti-markdown del {
          opacity: 0.62;
        }

        .gm-kurti-markdown input[type="checkbox"] {
          margin-right: 0.42em;
          accent-color: #dc2626;
        }

        .gm-kurti-markdown img {
          display: block;
          max-width: 100%;
          height: auto;
          margin: 0.55em 0;
          border-radius: 8px;
        }
      `}</style>
    </>
  );
}
