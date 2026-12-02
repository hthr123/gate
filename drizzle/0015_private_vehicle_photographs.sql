CREATE TABLE vehicle_photographs (
  vehicle_id integer PRIMARY KEY REFERENCES registered_vehicles(id) ON DELETE CASCADE,
  image bytea NOT NULL CHECK (octet_length(image) BETWEEN 4 AND 1048576)
);
