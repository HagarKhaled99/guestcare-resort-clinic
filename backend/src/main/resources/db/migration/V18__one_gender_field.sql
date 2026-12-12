-- Clinical feedback, corrected (Dec 2026): the clinic only wanted the word "Sex" shown as "Gender" – one field.
-- The existing "sex" column (FEMALE / MALE) is that field; the separate optional column from V16 is removed again.
ALTER TABLE patients DROP COLUMN gender;
