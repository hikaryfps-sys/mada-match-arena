ALTER TABLE public.games ADD COLUMN IF NOT EXISTS temporarily_unavailable boolean NOT NULL DEFAULT false;
UPDATE public.games SET temporarily_unavailable=(slug NOT IN ('ludo','chess'));
CREATE OR REPLACE FUNCTION public.guard_room_availability_and_time() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 NEW.turn_deadline:=NULL;
 IF TG_OP='INSERT' THEN
  IF EXISTS(SELECT 1 FROM public.games WHERE id=NEW.game_id AND (temporarily_unavailable OR NOT actif)) THEN RAISE EXCEPTION 'Jeu temporairement indisponible.'; END IF;
 ELSIF NEW.player_ids IS DISTINCT FROM OLD.player_ids AND cardinality(NEW.player_ids)>cardinality(OLD.player_ids) THEN
  IF EXISTS(SELECT 1 FROM public.games WHERE id=NEW.game_id AND (temporarily_unavailable OR NOT actif)) THEN RAISE EXCEPTION 'Jeu temporairement indisponible.'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER room_availability_no_deadline BEFORE INSERT OR UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.guard_room_availability_and_time();
UPDATE public.rooms SET turn_deadline=NULL WHERE turn_deadline IS NOT NULL;
COMMENT ON COLUMN public.rooms.turn_deadline IS 'DEPRECATED: games have no time limit; always NULL.';
COMMENT ON COLUMN public.rooms.turn_seconds IS 'DEPRECATED: retained for legacy clients only; no timer is enforced.';
CREATE OR REPLACE FUNCTION public.review_wallet_operation(p_admin uuid,p_transaction uuid,p_decision text,p_note text DEFAULT '') RETURNS public.transactions LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.transactions;
BEGIN
 IF NOT public.has_role(p_admin,'admin'::public.app_role) THEN RAISE EXCEPTION 'Accès administrateur requis.'; END IF;
 IF p_decision NOT IN ('valide','refuse') THEN RAISE EXCEPTION 'Décision invalide.'; END IF;
 SELECT * INTO t FROM public.transactions WHERE id=p_transaction FOR UPDATE;
 IF t.id IS NULL OR t.statut<>'en_attente' OR t.type NOT IN ('depot','retrait') THEN RAISE EXCEPTION 'Opération déjà traitée ou introuvable.'; END IF;
 IF (t.type='depot' AND p_decision='valide') OR (t.type='retrait' AND p_decision='refuse') THEN
  UPDATE public.profiles SET balance=balance+t.amount WHERE id=t.user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profil introuvable.'; END IF;
 END IF;
 UPDATE public.transactions SET statut=p_decision,admin_note=p_note,reviewed_by=p_admin,reviewed_at=now() WHERE id=t.id RETURNING * INTO t;
 RETURN t;
END $$;
REVOKE ALL ON FUNCTION public.review_wallet_operation(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.review_wallet_operation(uuid,uuid,text,text) TO service_role;