ALTER TABLE vehicle_movements
  ADD COLUMN IF NOT EXISTS driver_verified boolean NOT NULL DEFAULT false;
