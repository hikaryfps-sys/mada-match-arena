CREATE OR REPLACE FUNCTION public.commit_room_payload(p_user uuid,p_room uuid,p_expected jsonb,p_step jsonb) RETURNS public.rooms LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.commit_room_step(p_user,p_room,p_expected,p_step->'nextState',(p_step->>'nextTurn')::uuid,(p_step->>'finished')::boolean,(p_step->>'winnerId')::uuid,p_step->>'endReason',p_step->'moveRecord');
$$;
REVOKE ALL ON FUNCTION public.commit_room_payload(uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_room_payload(uuid,uuid,jsonb,jsonb) TO service_role;