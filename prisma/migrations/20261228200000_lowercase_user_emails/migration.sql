-- Sign-in and password reset look accounts up by the lowercased address, so a
-- mixed-case one saved by an organizer locked its owner out. Colliding rows stay.
UPDATE "users" u
SET "email" = lower(u."email")
WHERE u."email" <> lower(u."email")
  AND NOT EXISTS (
    SELECT 1 FROM "users" o WHERE o."id" <> u."id" AND lower(o."email") = lower(u."email")
  );
