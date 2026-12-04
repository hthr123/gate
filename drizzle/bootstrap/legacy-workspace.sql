-- Generated from the legacy schema at a26fae7919a0ab8c3f4abe4b5d10f34dd998255c.
CREATE TABLE "activity_logs" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"log_id" text NOT NULL,
	"site_id" text NOT NULL,
	"timestamp" text NOT NULL,
	"guard_name" text NOT NULL,
	"callsign" text NOT NULL,
	"type" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "checkpoints" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"checkpoint_id" text NOT NULL,
	"site_id" text NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"zone" text NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"last_scanned_sec_ago" integer NOT NULL,
	"interval_sec" integer NOT NULL,
	"last_guard_name" text NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "guards" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"guard_id" text NOT NULL,
	"site_id" text NOT NULL,
	"callsign" text NOT NULL,
	"name" text NOT NULL,
	"badge_id" text NOT NULL,
	"role" text NOT NULL,
	"post" text NOT NULL,
	"avatar_url" text,
	"initials" text NOT NULL,
	"status" text NOT NULL,
	"route_id" text,
	"waypoint_index" integer DEFAULT 0 NOT NULL,
	"segment_progress" double precision DEFAULT 0 NOT NULL,
	"pos_x" integer NOT NULL,
	"pos_y" integer NOT NULL,
	"battery_pct" integer NOT NULL,
	"radio_dbm" integer NOT NULL,
	"last_check_in_sec_ago" integer NOT NULL,
	"check_in_interval_sec" integer NOT NULL,
	"shift_window" text NOT NULL,
	"notes" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "incidents" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"incident_id" text NOT NULL,
	"site_id" text NOT NULL,
	"title" text NOT NULL,
	"zone" text NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"severity" text NOT NULL,
	"status" text NOT NULL,
	"reported_at" text NOT NULL,
	"assigned_guard_id" text NOT NULL,
	"assigned_guard_name" text NOT NULL,
	"description" text NOT NULL,
	"resolution_note" text,
	"photo_evidence" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "maps_briefings" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"site_id" text NOT NULL,
	"site_name" text NOT NULL,
	"address" text NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"summary" text NOT NULL,
	"places" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "pass_down_logs" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"pass_down_id" text NOT NULL,
	"site_id" text NOT NULL,
	"shift_window" text NOT NULL,
	"shift_name" text NOT NULL,
	"outgoing_guard_name" text NOT NULL,
	"outgoing_guard_callsign" text NOT NULL,
	"incoming_guard_name" text NOT NULL,
	"incoming_guard_callsign" text NOT NULL,
	"keys_accounted_for" boolean DEFAULT true NOT NULL,
	"radios_accounted_for" boolean DEFAULT true NOT NULL,
	"equipment_notes" text NOT NULL,
	"patrol_vehicle_mileage" integer,
	"standing_orders" jsonb NOT NULL,
	"open_hazards" text NOT NULL,
	"acknowledged" boolean DEFAULT false NOT NULL,
	"logged_at" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "push_alerts" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"alert_id" text NOT NULL,
	"site_id" text NOT NULL,
	"sensor_code" text NOT NULL,
	"sensor_type" text NOT NULL,
	"zone" text NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"severity" text NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"detected_at" text NOT NULL,
	"target_guard_ids" jsonb NOT NULL,
	"target_guard_callsigns" jsonb NOT NULL,
	"acknowledged_by_callsigns" jsonb NOT NULL,
	"status" text NOT NULL,
	"delivery_channel" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "sensors" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"sensor_id" text NOT NULL,
	"site_id" text NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"type" text NOT NULL,
	"zone" text NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"armed" boolean DEFAULT true NOT NULL
);

CREATE TABLE "shifts" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"shift_id" text NOT NULL,
	"site_id" text NOT NULL,
	"shift_name" text NOT NULL,
	"window" text NOT NULL,
	"post" text NOT NULL,
	"guard_id" text NOT NULL,
	"guard_name" text NOT NULL,
	"callsign" text NOT NULL,
	"status" text NOT NULL
);

CREATE TABLE "sites" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"site_id" text NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"timezone_label" text NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"buildings" jsonb NOT NULL,
	"gates" jsonb NOT NULL,
	"patrol_routes" jsonb NOT NULL,
	"zone_options" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);

CREATE TABLE "visitor_logs" (
	"pk" serial PRIMARY KEY NOT NULL,
	"owner_uid" text NOT NULL,
	"visitor_id" text NOT NULL,
	"site_id" text NOT NULL,
	"visitor_name" text NOT NULL,
	"company" text NOT NULL,
	"purpose" text NOT NULL,
	"vehicle_plate" text,
	"badge_number" text NOT NULL,
	"host_person" text NOT NULL,
	"checked_in_at" text NOT NULL,
	"checked_out_at" text,
	"status" text NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);

ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "guards" ADD CONSTRAINT "guards_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "maps_briefings" ADD CONSTRAINT "maps_briefings_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "pass_down_logs" ADD CONSTRAINT "pass_down_logs_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "push_alerts" ADD CONSTRAINT "push_alerts_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "sensors" ADD CONSTRAINT "sensors_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "sites" ADD CONSTRAINT "sites_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "visitor_logs" ADD CONSTRAINT "visitor_logs_owner_uid_users_uid_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "activity_logs_owner_log_idx" ON "activity_logs" USING btree ("owner_uid","log_id");
CREATE UNIQUE INDEX "checkpoints_owner_cp_idx" ON "checkpoints" USING btree ("owner_uid","checkpoint_id");
CREATE UNIQUE INDEX "guards_owner_guard_idx" ON "guards" USING btree ("owner_uid","guard_id");
CREATE UNIQUE INDEX "incidents_owner_inc_idx" ON "incidents" USING btree ("owner_uid","incident_id");
CREATE UNIQUE INDEX "maps_briefings_owner_site_idx" ON "maps_briefings" USING btree ("owner_uid","site_id");
CREATE UNIQUE INDEX "pass_down_logs_owner_pd_idx" ON "pass_down_logs" USING btree ("owner_uid","pass_down_id");
CREATE UNIQUE INDEX "push_alerts_owner_alert_idx" ON "push_alerts" USING btree ("owner_uid","alert_id");
CREATE UNIQUE INDEX "sensors_owner_sensor_idx" ON "sensors" USING btree ("owner_uid","sensor_id");
CREATE UNIQUE INDEX "shifts_owner_shift_idx" ON "shifts" USING btree ("owner_uid","shift_id");
CREATE UNIQUE INDEX "sites_owner_site_idx" ON "sites" USING btree ("owner_uid","site_id");
CREATE UNIQUE INDEX "visitor_logs_owner_visitor_idx" ON "visitor_logs" USING btree ("owner_uid","visitor_id");
