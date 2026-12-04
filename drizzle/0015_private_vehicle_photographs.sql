CREATE TABLE vehicle_photographs (
  vehicle_id integer PRIMARY KEY REFERENCES registered_vehicles(id) ON DELETE CASCADE,
  image bytea NOT NULL CONSTRAINT vehicle_photographs_image_size_check CHECK (octet_length(image) BETWEEN 4 AND 1048576)
);
