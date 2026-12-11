-- Bracket points, March Madness style (Grant, 2026-12-11: "score it like march madness
-- would"): 10 a correct first-round pick, doubling each round, 20 / 40 / 80. Max 280.
-- Replaces 003's 1 / 2 / 4 / 8. The points live on the slot, so this one update rescores
-- every bracket everywhere at once.
update bowl_bracket_slots set points = case round
  when 'R1' then 10 when 'QF' then 20 when 'SF' then 40 when 'F' then 80 end;
