ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS payout_ar integer NOT NULL DEFAULT 0;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS participant_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[];
UPDATE public.matches SET participant_ids = array_remove(ARRAY[player1_id,player2_id],NULL) WHERE cardinality(participant_ids)=0;
CREATE POLICY "All seated players read match" ON public.matches FOR SELECT TO authenticated USING (auth.uid() = ANY(participant_ids));
CREATE OR REPLACE FUNCTION public.finish_room_economy(p_room uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.rooms; pid uuid; credit integer; pts integer;
BEGIN
 SELECT * INTO r FROM public.rooms WHERE id=p_room FOR UPDATE;
 IF r.id IS NULL OR r.statut <> 'terminee' OR r.payout_settled THEN RETURN; END IF;
 PERFORM id FROM public.profiles WHERE id=ANY(r.player_ids) ORDER BY id FOR UPDATE;
 INSERT INTO public.matches(game_id,room_id,player1_id,player2_id,winner_id,result,score_p1,score_p2,participant_ids,metadata)
 VALUES(r.game_id,r.id,r.joueur1,r.joueur2,r.winner_id,CASE WHEN r.winner_id IS NULL THEN 'draw' WHEN r.winner_id=r.joueur1 THEN 'win' ELSE 'loss' END,
 CASE WHEN r.winner_id IS NULL THEN 35 WHEN r.winner_id=r.joueur1 THEN 100 ELSE 15 END,
 CASE WHEN r.winner_id IS NULL THEN 35 WHEN r.winner_id=r.joueur2 THEN 100 ELSE 15 END,r.player_ids,jsonb_build_object('stake',r.stake,'payout',r.payout_ar,'end_reason',r.end_reason));
 FOREACH pid IN ARRAY r.player_ids LOOP
  credit := CASE WHEN r.winner_id IS NULL THEN r.stake WHEN r.winner_id=pid THEN r.payout_ar ELSE 0 END;
  pts := CASE WHEN r.winner_id IS NULL THEN 35 WHEN r.winner_id=pid THEN 100 ELSE 15 END;
  UPDATE public.profiles SET balance=balance+credit,games_played=games_played+1,wins=wins+CASE WHEN r.winner_id=pid THEN 1 ELSE 0 END WHERE id=pid;
  INSERT INTO public.leaderboard(user_id,game_id,points,wins,matches_count) VALUES(pid,r.game_id,pts,CASE WHEN r.winner_id=pid THEN 1 ELSE 0 END,1);
  IF credit>0 THEN INSERT INTO public.transactions(user_id,type,provider,amount,reference,statut) VALUES(pid,'gain','jeu',credit,'FIN-'||r.invite_code,'valide'); END IF;
 END LOOP;
 UPDATE public.rooms SET payout_settled=true WHERE id=r.id;
END $$;
REVOKE ALL ON FUNCTION public.finish_room_economy(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_room_economy(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.create_staked_room(p_user uuid,p_game uuid,p_code text,p_stake integer,p_public boolean,p_seconds integer,p_payout integer) RETURNS public.rooms LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g public.games; r public.rooms;
BEGIN
 SELECT * INTO g FROM public.games WHERE id=p_game AND actif AND mode='multiplayer';
 IF g.id IS NULL OR g.slug NOT IN ('ludo','chess','dune-rush') THEN RAISE EXCEPTION 'Jeu indisponible.'; END IF;
 IF p_stake<g.min_stake OR p_stake>5000000 OR p_seconds<15 OR p_seconds>90 OR p_payout<0 OR p_payout>p_stake*g.max_players THEN RAISE EXCEPTION 'Mise ou gain invalide.'; END IF;
 UPDATE public.profiles SET balance=balance-p_stake WHERE id=p_user AND balance>=p_stake;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant pour cette mise.'; END IF;
 INSERT INTO public.rooms(game_id,invite_code,is_public,joueur1,player_ids,max_players,stake,turn_seconds,payout_ar,player_seen_at)
 VALUES(p_game,p_code,p_public,p_user,ARRAY[p_user],g.max_players,p_stake,p_seconds,p_payout,jsonb_build_object(p_user::text,now())) RETURNING * INTO r;
 IF p_stake>0 THEN INSERT INTO public.transactions(user_id,type,provider,amount,reference,statut) VALUES(p_user,'mise','jeu',p_stake,'MISE-'||p_code,'valide'); END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.create_staked_room(uuid,uuid,text,integer,boolean,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_staked_room(uuid,uuid,text,integer,boolean,integer,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.join_staked_room(p_user uuid,p_room uuid,p_expected uuid[],p_state jsonb) RETURNS public.rooms LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.rooms; ids uuid[]; seen jsonb;
BEGIN
 SELECT * INTO r FROM public.rooms WHERE id=p_room FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION 'Salon introuvable.'; END IF;
 IF p_user=ANY(r.player_ids) THEN RETURN r; END IF;
 IF r.statut<>'attente' OR cardinality(r.player_ids)>=r.max_players THEN RAISE EXCEPTION 'Salon complet.'; END IF;
 IF r.player_ids IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Le salon a changé, réessayez.'; END IF;
 UPDATE public.profiles SET balance=balance-r.stake WHERE id=p_user AND balance>=r.stake;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant pour cette mise.'; END IF;
 ids:=array_append(r.player_ids,p_user);
 seen:=r.player_seen_at||jsonb_build_object(p_user::text,now());
 IF cardinality(ids)=r.max_players THEN SELECT jsonb_object_agg(x::text,now()) INTO seen FROM unnest(ids) x; END IF;
 UPDATE public.rooms SET player_ids=ids,joueur2=coalesce(joueur2,p_user),player_seen_at=seen,
 statut=CASE WHEN cardinality(ids)=max_players THEN 'en_cours' ELSE 'attente' END,
 etat_json=CASE WHEN cardinality(ids)=max_players THEN p_state ELSE etat_json END,
 tour_actuel=CASE WHEN cardinality(ids)=max_players THEN ids[1] ELSE NULL END,
 turn_deadline=CASE WHEN cardinality(ids)=max_players THEN now()+make_interval(secs=>turn_seconds) ELSE NULL END,
 player1_seen_at=now(),player2_seen_at=now(),updated_at=now() WHERE id=r.id RETURNING * INTO r;
 IF r.stake>0 THEN INSERT INTO public.transactions(user_id,type,provider,amount,reference,statut) VALUES(p_user,'mise','jeu',r.stake,'MISE-'||r.invite_code,'valide'); END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.join_staked_room(uuid,uuid,uuid[],jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.join_staked_room(uuid,uuid,uuid[],jsonb) TO service_role;