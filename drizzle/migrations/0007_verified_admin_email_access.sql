CREATE TABLE public.admin_email_allowlist(email text PRIMARY KEY);
GRANT ALL ON public.admin_email_allowlist TO service_role;
ALTER TABLE public.admin_email_allowlist ENABLE ROW LEVEL SECURITY;
INSERT INTO public.admin_email_allowlist(email) VALUES ('entrejfk@gmail.com'),('minexediii@gmail.com');
CREATE OR REPLACE FUNCTION public.assign_verified_admin_email() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF EXISTS(SELECT 1 FROM public.admin_email_allowlist WHERE email=lower(OLD.email)) AND (NEW.email_confirmed_at IS NULL OR NOT EXISTS(SELECT 1 FROM public.admin_email_allowlist WHERE email=lower(NEW.email))) THEN
   DELETE FROM public.user_roles WHERE user_id=NEW.id AND role='admin';
  END IF;
 END IF;
 IF NEW.email_confirmed_at IS NOT NULL AND EXISTS(SELECT 1 FROM public.admin_email_allowlist WHERE email=lower(NEW.email)) THEN
  INSERT INTO public.user_roles(user_id,role) VALUES(NEW.id,'admin') ON CONFLICT(user_id,role) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_verified_admin_email() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER assign_admin_on_verified_email AFTER INSERT OR UPDATE OF email,email_confirmed_at ON auth.users FOR EACH ROW EXECUTE FUNCTION public.assign_verified_admin_email();