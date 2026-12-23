CREATE TABLE "holding" (
	"user_id" text NOT NULL,
	"outcome_id" text NOT NULL,
	"side" text NOT NULL,
	"shares" bigint NOT NULL,
	"cost_cents" bigint NOT NULL,
	"profit_cents" bigint DEFAULT 0 NOT NULL,
	"bought_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "holding_user_id_outcome_id_side_pk" PRIMARY KEY("user_id","outcome_id","side"),
	CONSTRAINT "holding_shares_not_negative" CHECK ("holding"."shares" >= 0)
);
--> statement-breakpoint
CREATE TABLE "outcome" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"name" text NOT NULL,
	"chance" double precision NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question" (
	"id" text PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"winner_id" text,
	"settled_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "holding" ADD CONSTRAINT "holding_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holding" ADD CONSTRAINT "holding_outcome_id_outcome_id_fk" FOREIGN KEY ("outcome_id") REFERENCES "public"."outcome"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcome" ADD CONSTRAINT "outcome_question_id_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "holding_outcome_idx" ON "holding" USING btree ("outcome_id");--> statement-breakpoint
CREATE INDEX "outcome_question_idx" ON "outcome" USING btree ("question_id");