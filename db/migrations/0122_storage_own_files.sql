-- Almacenamiento: cada usuario solo puede subir, cambiar o borrar sus propios
-- archivos. Antes, cualquier usuario con sesión podía sobrescribir o borrar
-- fotos de otros en avatars, resources y exercise-media.
--   avatars:                    <id del usuario>.<ext>
--   resources, exercise-media:  <id del usuario>/...
-- La lectura pública no cambia. Las subidas del navegador usan un permiso
-- firmado que pide el servidor (app/api/storage/upload-url) con la sesión del
-- usuario, así que estas políticas se siguen aplicando.
-- Idempotente: se borran y se vuelven a crear.

DROP POLICY IF EXISTS "Auth upload avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth update avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth delete avatars" ON storage.objects;
DROP POLICY IF EXISTS "Auth upload resources" ON storage.objects;
DROP POLICY IF EXISTS "Auth update resources" ON storage.objects;
DROP POLICY IF EXISTS "Auth delete resources" ON storage.objects;
DROP POLICY IF EXISTS "Auth upload exercise-media" ON storage.objects;
DROP POLICY IF EXISTS "Auth update exercise-media" ON storage.objects;
DROP POLICY IF EXISTS "Auth delete exercise-media" ON storage.objects;

CREATE POLICY "Auth upload avatars" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND name LIKE (auth.uid())::text || '.%' AND position('/' in name) = 0);
CREATE POLICY "Auth update avatars" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND name LIKE (auth.uid())::text || '.%' AND position('/' in name) = 0)
  WITH CHECK (bucket_id = 'avatars' AND name LIKE (auth.uid())::text || '.%' AND position('/' in name) = 0);
CREATE POLICY "Auth delete avatars" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND name LIKE (auth.uid())::text || '.%' AND position('/' in name) = 0);

CREATE POLICY "Auth upload resources" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'resources' AND (storage.foldername(name))[1] = (auth.uid())::text);
CREATE POLICY "Auth update resources" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'resources' AND (storage.foldername(name))[1] = (auth.uid())::text)
  WITH CHECK (bucket_id = 'resources' AND (storage.foldername(name))[1] = (auth.uid())::text);
CREATE POLICY "Auth delete resources" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'resources' AND (storage.foldername(name))[1] = (auth.uid())::text);

CREATE POLICY "Auth upload exercise-media" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'exercise-media' AND (storage.foldername(name))[1] = (auth.uid())::text);
CREATE POLICY "Auth update exercise-media" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'exercise-media' AND (storage.foldername(name))[1] = (auth.uid())::text)
  WITH CHECK (bucket_id = 'exercise-media' AND (storage.foldername(name))[1] = (auth.uid())::text);
CREATE POLICY "Auth delete exercise-media" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'exercise-media' AND (storage.foldername(name))[1] = (auth.uid())::text);
