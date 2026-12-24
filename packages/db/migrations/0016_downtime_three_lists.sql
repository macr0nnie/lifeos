-- Downtime has three lists now. Paused and dropped titles go to Want to watch; their notes keep what they were.
UPDATE "media_items" SET "notes" = concat_ws(E'\n', "notes", 'Was ' || "status"), "status" = 'planning' WHERE "status" IN ('paused', 'dropped');
