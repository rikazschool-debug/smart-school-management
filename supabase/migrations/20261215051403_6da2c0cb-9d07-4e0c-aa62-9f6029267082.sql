DROP POLICY IF EXISTS site_texts_public_read ON public.site_texts;
CREATE POLICY site_texts_public_read
ON public.site_texts
FOR SELECT
TO anon, authenticated
USING (key = 'text_edit_test');