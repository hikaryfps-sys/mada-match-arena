CREATE OR REPLACE FUNCTION public.control_staked_room(p_user uuid,p_room uuid,p_action text) RETURNS public.rooms LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.rooms; active uuid[]; excluded jsonb; pid uuid; loser uuid; reason text; next_id uuid; i integer; step integer;
BEGIN
 SELECT * INTO r FROM public.rooms WHERE id=p_room FOR UPDATE;
 IF r.id IS NULL OR NOT p_user=ANY(r.player_ids) THEN RAISE EXCEPTION 'Accès refusé.'; END IF;
 IF p_action='heartbeat' THEN
  UPDATE public.rooms SET player_seen_at=player_seen_at||jsonb_build_object(p_user::text,now()),
  player1_seen_at=CASE WHEN joueur1=p_user THEN now() ELSE player1_seen_at END,
  player2_seen_at=CASE WHEN joueur2=p_user THEN now() ELSE player2_seen_at END WHERE id=r.id RETURNING * INTO r;
  RETURN r;
 END IF;
 IF p_action='cancel_waiting' THEN
  IF r.statut<>'attente' THEN RAISE EXCEPTION 'La partie a déjà commencé.'; END IF;
  IF p_user=r.joueur1 THEN active:=r.player_ids; ELSE active:=ARRAY[p_user]; END IF;
  PERFORM id FROM public.profiles WHERE id=ANY(active) ORDER BY id FOR UPDATE;
  FOREACH pid IN ARRAY active LOOP
   UPDATE public.profiles SET balance=balance+r.stake WHERE id=pid;
   IF r.stake>0 THEN INSERT INTO public.transactions(user_id,type,provider,amount,reference,statut) VALUES(pid,'gain','jeu',r.stake,'ANNUL-'||r.invite_code,'valide'); END IF;
  END LOOP;
  IF p_user=r.joueur1 THEN DELETE FROM public.rooms WHERE id=r.id;
  ELSE UPDATE public.rooms SET player_ids=array_remove(player_ids,p_user),joueur2=CASE WHEN joueur2=p_user THEN NULL ELSE joueur2 END,updated_at=now() WHERE id=r.id; END IF;
  RETURN r;
 END IF;
 IF r.statut<>'en_cours' THEN RETURN r; END IF;
 excluded:=coalesce(r.etat_json->'eliminated','[]'::jsonb);
 SELECT coalesce(array_agg(x ORDER BY n),ARRAY[]::uuid[]) INTO active FROM unnest(r.player_ids) WITH ORDINALITY u(x,n) WHERE NOT excluded ? x::text;
 IF p_action IN ('offer_draw','accept_draw') THEN
  IF r.max_players>2 THEN RAISE EXCEPTION 'Égalité convenue réservée aux duels.'; END IF;
  IF p_action='offer_draw' THEN UPDATE public.rooms SET draw_offered_by=p_user WHERE id=r.id RETURNING * INTO r; RETURN r; END IF;
  IF r.draw_offered_by IS NULL OR r.draw_offered_by=p_user THEN RAISE EXCEPTION 'Aucune proposition adverse.'; END IF;
  UPDATE public.rooms SET statut='terminee',winner_id=NULL,end_reason='egalite',tour_actuel=NULL,updated_at=now() WHERE id=r.id;
  PERFORM public.finish_room_economy(r.id);
 ELSIF p_action IN ('resign','check_time') THEN
  IF p_action='resign' THEN
   IF NOT p_user=ANY(active) THEN RETURN r; END IF;
   loser:=p_user; reason:='abandon';
  ELSE
   FOREACH pid IN ARRAY active LOOP
    IF now()-coalesce((r.player_seen_at->>pid::text)::timestamptz,r.player1_seen_at)>interval '30 seconds' AND pid<>p_user THEN loser:=pid; reason:='deconnexion'; EXIT; END IF;
   END LOOP;
   IF loser IS NULL AND r.turn_deadline<now() THEN loser:=r.tour_actuel; reason:='temps_ecoule'; END IF;
  END IF;
  IF loser IS NULL THEN RETURN r; END IF;
  active:=array_remove(active,loser);
  IF cardinality(active)=1 THEN
   UPDATE public.rooms SET statut='terminee',winner_id=active[1],end_reason=reason,tour_actuel=NULL,updated_at=now() WHERE id=r.id;
   PERFORM public.finish_room_economy(r.id);
  ELSE
   excluded:=excluded||to_jsonb(loser::text);
   next_id:=r.tour_actuel;
   IF next_id=loser THEN
    i:=array_position(r.player_ids,loser);
    FOR step IN 1..cardinality(r.player_ids) LOOP
     next_id:=r.player_ids[((i-1+step)%cardinality(r.player_ids))+1];
     EXIT WHEN next_id=ANY(active);
    END LOOP;
   END IF;
   UPDATE public.rooms SET etat_json=CASE WHEN r.tour_actuel=loser THEN jsonb_set(jsonb_set(etat_json,'{eliminated}',excluded),'{phase}',to_jsonb('roll'::text)) ELSE jsonb_set(etat_json,'{eliminated}',excluded) END,tour_actuel=next_id,
   turn_deadline=CASE WHEN r.tour_actuel=loser THEN now()+make_interval(secs=>turn_seconds) ELSE turn_deadline END,updated_at=now() WHERE id=r.id;
  END IF;
 ELSE RAISE EXCEPTION 'Action invalide.';
 END IF;
 SELECT * INTO r FROM public.rooms WHERE id=p_room;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.control_staked_room(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.control_staked_room(uuid,uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.commit_room_step(p_user uuid,p_room uuid,p_expected jsonb,p_state jsonb,p_next uuid,p_finished boolean,p_winner uuid,p_reason text,p_record jsonb) RETURNS public.rooms LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.rooms; bonus integer:=0; seq integer; slug text;
BEGIN
 SELECT * INTO r FROM public.rooms WHERE id=p_room FOR UPDATE;
 IF r.id IS NULL OR r.statut<>'en_cours' OR NOT p_user=ANY(r.player_ids) OR r.tour_actuel<>p_user THEN RAISE EXCEPTION 'Ce n''est pas votre tour.'; END IF;
 IF r.turn_deadline<now() THEN RAISE EXCEPTION 'Temps écoulé.'; END IF;
 IF r.etat_json IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Coup déjà traité, actualisez la partie.'; END IF;
 IF p_winner IS NOT NULL AND NOT p_winner=ANY(r.player_ids) THEN RAISE EXCEPTION 'Résultat invalide.'; END IF;
 SELECT g.slug INTO slug FROM public.games g WHERE g.id=r.game_id;
 IF slug='dune-rush' THEN
  bonus:=coalesce((p_state->'earnedAr'->>p_user::text)::integer,0)-coalesce((r.etat_json->'earnedAr'->>p_user::text)::integer,0);
  IF bonus NOT IN (0,2) THEN RAISE EXCEPTION 'Bonus invalide.'; END IF;
 END IF;
 SELECT coalesce(max(numero),0)+1 INTO seq FROM public.moves WHERE room_id=r.id;
 INSERT INTO public.moves(room_id,joueur,coup_json,numero) VALUES(r.id,p_user,p_record,seq);
 UPDATE public.rooms SET etat_json=p_state,tour_actuel=p_next,statut=CASE WHEN p_finished THEN 'terminee' ELSE 'en_cours' END,winner_id=p_winner,end_reason=p_reason,
 turn_deadline=CASE WHEN p_finished THEN NULL ELSE now()+make_interval(secs=>turn_seconds) END,draw_offered_by=NULL,
 player_seen_at=player_seen_at||jsonb_build_object(p_user::text,now()),updated_at=now() WHERE id=r.id;
 IF bonus>0 THEN
  UPDATE public.profiles SET balance=balance+bonus WHERE id=p_user;
  INSERT INTO public.transactions(user_id,type,provider,amount,reference,statut) VALUES(p_user,'gain','jeu',bonus,'DUNE-'||r.invite_code||'-'||seq,'valide');
 END IF;
 IF p_finished THEN PERFORM public.finish_room_economy(r.id); END IF;
 SELECT * INTO r FROM public.rooms WHERE id=p_room;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.commit_room_step(uuid,uuid,jsonb,jsonb,uuid,boolean,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_room_step(uuid,uuid,jsonb,jsonb,uuid,boolean,uuid,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.request_wallet_operation(p_user uuid,p_kind text,p_amount integer,p_provider text,p_phone text,p_reference text) RETURNS public.transactions LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.transactions;
BEGIN
 IF p_kind NOT IN ('depot','retrait') OR p_provider NOT IN ('mvola','orange_money','airtel_money') OR p_amount>50000000 OR p_amount<(CASE WHEN p_kind='depot' THEN 1000 ELSE 2000 END) THEN RAISE EXCEPTION 'Montant inférieur au minimum autorisé.'; END IF;
 IF p_kind='retrait' THEN
  UPDATE public.profiles SET balance=balance-p_amount WHERE id=p_user AND balance>=p_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant pour ce retrait.'; END IF;
 END IF;
 INSERT INTO public.transactions(user_id,type,amount,provider,phone,reference,statut) VALUES(p_user,p_kind,p_amount,p_provider,p_phone,p_reference,'en_attente') RETURNING * INTO t;
 RETURN t;
END $$;
REVOKE ALL ON FUNCTION public.request_wallet_operation(uuid,text,integer,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_wallet_operation(uuid,text,integer,text,text,text) TO service_role;