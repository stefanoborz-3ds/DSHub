-- =============================================================================
-- MATERIE INIZIALI (facoltativo)
-- Elenco tipico di una scuola secondaria di secondo grado. Puoi modificarlo
-- liberamente: i rappresentanti gestiscono le materie anche dall'app
-- (Amministrazione → Materie).
-- =============================================================================
insert into public.subjects (name, color, sort_order) values
  ('Italiano',          '#e11d48', 10),
  ('Storia',            '#b45309', 20),
  ('Matematica',        '#2563eb', 30),
  ('Fisica',            '#7c3aed', 40),
  ('Inglese',           '#0891b2', 50),
  ('Scienze',           '#16a34a', 60),
  ('Filosofia',         '#9333ea', 70),
  ('Informatica',       '#0f766e', 80),
  ('Arte',              '#db2777', 90),
  ('Scienze motorie',   '#ea580c', 100),
  ('Religione',         '#64748b', 110),
  ('Educazione civica', '#4d7c0f', 120)
on conflict do nothing;
