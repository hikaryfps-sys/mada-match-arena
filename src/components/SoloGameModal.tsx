import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { X, RotateCcw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { startSoloSessionFn, submitSoloActionFn } from "@/lib/games.functions";
import { triggerHaptic } from "@/hooks/use-auth";

export interface GameItem {
  id: string;
  slug: string;
  nom: string;
  icone: string;
  url_html: string;
  description: string;
  mode: string;
  accent_color: string;
}

interface SoloGameModalProps {
  game: GameItem;
  onClose: () => void;
}

export function SoloGameModal({ game, onClose }: SoloGameModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const initPayloadRef = useRef<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const startSolo = useServerFn(startSoloSessionFn);
  const submitAction = useServerFn(submitSoloActionFn);
  const queryClient = useQueryClient();

  const postToIframe = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const targetOrigin = game.url_html.startsWith("http")
      ? new URL(game.url_html).origin
      : window.location.origin;
    win.postMessage(payload, targetOrigin);
  }, [game.url_html]);

  const initSession = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await startSolo({ data: { gameId: game.id } });
      sessionIdRef.current = res.sessionId;
      const payload = {
        type: "SOLO_INIT",
        sessionId: res.sessionId,
        balance: res.balance,
        questions: res.questions,
      };
      initPayloadRef.current = payload;
      postToIframe(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connectez-vous pour jouer.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [game.id, postToIframe, startSolo]);

  useEffect(() => {
    initSession();
  }, [initSession]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const msg = event.data as Record<string, unknown> | null;
      if (!msg || typeof msg !== "object") return;

      if (msg["type"] === "IFRAME_READY") {
        if (initPayloadRef.current) postToIframe(initPayloadRef.current);
        return;
      }

      if (msg["type"] === "SOLO_RESTART") {
        await initSession();
        return;
      }

      const sessionId = sessionIdRef.current;
      if (!sessionId) return;

      if (msg["type"] === "SOLO_ACTION") {
        try {
          triggerHaptic(12);
          const action = msg["action"] as "submit_maths" | "spin_chou_reny";
          const result = await submitAction({
            data: {
              sessionId,
              action,
              answers: action === "submit_maths" ? (msg["answers"] as Record<string, number>) : undefined,
              bet: action === "spin_chou_reny" ? Number(msg["bet"] ?? 0) : undefined,
            },
          });
          postToIframe({ type: "SOLO_RESULT", ...result });
          queryClient.invalidateQueries({ queryKey: ["wallet-profile"] });
          queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Action refusée par le serveur.";
          postToIframe({ type: "ERROR", message });
          toast.error(message);
        }
        return;
      }

      // Support generic postMessage score protocol for any external game added to `games`
      if (msg["type"] === "GAME_SCORE" && typeof msg["score"] === "number") {
        try {
          const result = await submitAction({
            data: { sessionId, action: "report_score", score: Math.round(msg["score"]) },
          });
          if (result.kind === "custom") {
            toast.success(`Score vérifié et enregistré : ${result.score} pts`);
          }
          queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
          queryClient.invalidateQueries({ queryKey: ["wallet-profile"] });
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Impossible d'enregistrer le score.");
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [initSession, postToIframe, queryClient, submitAction]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="apple-glass-header flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl">{game.icone}</span>
          <div>
            <div className="text-sm font-semibold leading-tight">{game.nom}</div>
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3 w-3 text-success" />
              Score calculé côté serveur
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={initSession}
            aria-label="Recommencer"
            className="apple-pressable flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le jeu"
            className="apple-pressable flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-sm font-medium text-destructive">{errorMsg}</p>
          <button
            type="button"
            onClick={onClose}
            className="apple-pressable rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            Retour aux jeux
          </button>
        </div>
      ) : (
        <div className="relative flex-1">
          {loading ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-sm">
              <div className="rounded-2xl bg-card px-4 py-2.5 text-xs font-medium shadow-md">
                Initialisation sécurisée...
              </div>
            </div>
          ) : null}
          <iframe
            ref={iframeRef}
            src={game.url_html}
            title={game.nom}
            sandbox="allow-scripts allow-same-origin"
            className="h-full w-full border-0"
          />
        </div>
      )}
    </div>
  );
}