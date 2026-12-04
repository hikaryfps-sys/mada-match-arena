import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { MIN_DEPOSIT_AR, MIN_WITHDRAWAL_AR } from "@/lib/economy";

export const getMyProfileAndWalletFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [{ data: profile }, { data: isAdmin }, { data: transactions }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).single(),
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase
        .from("transactions")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    return {
      profile: profile ?? null,
      isAdmin: Boolean(isAdmin),
      transactions: transactions ?? [],
    };
  });

export const updateProfileFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        username: z.string().trim().min(2, "Pseudo trop court").max(32, "Pseudo trop long"),
        phone: z.string().trim().max(24).optional(),
        avatar_url: z.string().trim().max(300).optional(),
        sound_enabled: z.boolean().optional(),
        haptics_enabled: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const update: Database["public"]["Tables"]["profiles"]["Update"] = { username: data.username };
    if (data.phone !== undefined) update.phone = data.phone || null;
    if (data.avatar_url !== undefined) update.avatar_url = data.avatar_url || null;
    if (data.sound_enabled !== undefined) update.sound_enabled = data.sound_enabled;
    if (data.haptics_enabled !== undefined) update.haptics_enabled = data.haptics_enabled;

    const { data: updated, error } = await context.supabase
      .from("profiles")
      .update(update)
      .eq("id", context.userId)
      .select("*")
      .single();

    if (error || !updated) throw new Error("Impossible de mettre à jour le profil.");
    return updated;
  });

export const requestDepositFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        provider: z.enum(["mvola", "orange_money", "airtel_money"]),
        amount: z.number().int().min(MIN_DEPOSIT_AR, `Dépôt minimum : ${MIN_DEPOSIT_AR} Ar`).max(50000000),
        phone: z.string().trim().min(8, "Numéro mobile invalide").max(20),
        reference: z.string().trim().min(4, "Référence de transaction requise").max(60),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: tx, error } = await supabaseAdmin
      .from("transactions")
      .insert({
        user_id: context.userId,
        type: "depot",
        provider: data.provider,
        amount: data.amount,
        phone: data.phone,
        reference: data.reference,
        statut: "en_attente",
      })
      .select("*")
      .single();

    if (error || !tx) throw new Error("Erreur lors de la demande de dépôt.");
    return tx;
  });

export const requestWithdrawalFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        provider: z.enum(["mvola", "orange_money", "airtel_money"]),
        amount: z.number().int().min(MIN_WITHDRAWAL_AR, `Retrait minimum : ${MIN_WITHDRAWAL_AR} Ar`).max(50000000),
        phone: z.string().trim().min(8, "Numéro mobile invalide").max(20),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("balance")
      .eq("id", context.userId)
      .single();

    if (!profile || profile.balance < data.amount) {
      throw new Error("Solde insuffisant pour ce retrait.");
    }

    // Reserve funds immediately so pending withdrawals cannot be double-spent
    const { data: debited } = await supabaseAdmin
      .from("profiles")
      .update({ balance: profile.balance - data.amount })
      .eq("id", context.userId)
      .gte("balance", data.amount)
      .select("balance")
      .maybeSingle();

    if (!debited) throw new Error("Solde insuffisant pour ce retrait.");

    const { data: tx, error } = await supabaseAdmin
      .from("transactions")
      .insert({
        user_id: context.userId,
        type: "retrait",
        provider: data.provider,
        amount: data.amount,
        phone: data.phone,
        reference: `RET-${Date.now().toString().slice(-6)}`,
        statut: "en_attente",
      })
      .select("*")
      .single();

    if (error || !tx) {
      await supabaseAdmin
        .from("profiles")
        .update({ balance: profile.balance })
        .eq("id", context.userId);
      throw new Error("Erreur lors de la demande de retrait.");
    }
    return tx;
  });

export const adminListDataFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Accès réservé aux administrateurs.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: transactions }, { data: games }] = await Promise.all([
      supabaseAdmin
        .from("transactions")
        .select("*")
        .in("type", ["depot", "retrait"])
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin.from("games").select("*").order("sort_order", { ascending: true }),
    ]);

    const userIds = Array.from(new Set((transactions ?? []).map((t) => t.user_id)));
    const { data: profiles } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id, username, phone, balance").in("id", userIds)
      : { data: [] };
    const profMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]));

    return {
      transactions: (transactions ?? []).map((t) => ({
        ...t,
        user: profMap[t.user_id] ?? { id: t.user_id, username: "Utilisateur", phone: null, balance: 0 },
      })),
      games: games ?? [],
    };
  });

export const adminReviewTransactionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        transactionId: z.string().uuid(),
        decision: z.enum(["valide", "refuse"]),
        adminNote: z.string().trim().max(200).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Accès réservé aux administrateurs.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: tx } = await supabaseAdmin
      .from("transactions")
      .select("*")
      .eq("id", data.transactionId)
      .eq("statut", "en_attente")
      .maybeSingle();

    if (!tx) throw new Error("Transaction introuvable ou déjà traitée.");

    const { data: updated, error } = await supabaseAdmin
      .from("transactions")
      .update({
        statut: data.decision,
        admin_note: data.adminNote || null,
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", tx.id)
      .eq("statut", "en_attente")
      .select("*")
      .maybeSingle();

    if (error || !updated) throw new Error("Impossible de valider cette transaction.");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("balance")
      .eq("id", tx.user_id)
      .single();

    if (profile) {
      if (tx.type === "depot" && data.decision === "valide") {
        await supabaseAdmin
          .from("profiles")
          .update({ balance: profile.balance + tx.amount })
          .eq("id", tx.user_id);
      } else if (tx.type === "retrait" && data.decision === "refuse") {
        await supabaseAdmin
          .from("profiles")
          .update({ balance: profile.balance + tx.amount })
          .eq("id", tx.user_id);
      }
    }
    return updated;
  });

export const adminUpsertGameFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        slug: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/).optional(),
        nom: z.string().trim().min(2).max(60).optional(),
        icone: z.string().trim().min(1).max(8).optional(),
        url_html: z.string().trim().min(1).max(300).optional(),
        description: z.string().trim().max(240).optional(),
        mode: z.enum(["solo", "multiplayer"]).optional(),
        accent_color: z.string().trim().max(24).optional(),
        actif: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Accès réservé aux administrateurs.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.id) {
      const patch: Database["public"]["Tables"]["games"]["Update"] = {};
      if (data.nom !== undefined) patch.nom = data.nom;
      if (data.icone !== undefined) patch.icone = data.icone;
      if (data.url_html !== undefined) patch.url_html = data.url_html;
      if (data.description !== undefined) patch.description = data.description;
      if (data.actif !== undefined) patch.actif = data.actif;
      const { data: updated, error } = await supabaseAdmin
        .from("games")
        .update(patch)
        .eq("id", data.id)
        .select("*")
        .single();
      if (error) throw new Error("Mise à jour du jeu impossible.");
      return updated;
    }

    if (!data.slug || !data.nom || !data.url_html) {
      throw new Error("Slug, nom et URL HTML sont requis.");
    }
    const { data: inserted, error } = await supabaseAdmin
      .from("games")
      .insert({
        slug: data.slug,
        nom: data.nom,
        icone: data.icone ?? "🎮",
        url_html: data.url_html,
        description: data.description ?? "",
        mode: data.mode ?? "solo",
        accent_color: data.accent_color ?? "#007AFF",
        actif: data.actif ?? true,
      })
      .select("*")
      .single();
    if (error) throw new Error("Impossible d'ajouter ce jeu (slug déjà utilisé ?).");
    return inserted;
  });