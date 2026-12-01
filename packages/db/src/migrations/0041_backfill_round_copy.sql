-- Move per-round hub copy from the translation files into the configurable rounds.
UPDATE "rounds" SET "tagline" = '{"en": "The Ignition", "vi": "The Ignition"}'::jsonb,
	"description" = '{"en": "Create a team and begin your MASC journey.", "vi": "Đăng ký đội thi để bắt đầu hành trình cùng MASC."}'::jsonb,
	"elimination_message" = '{"en": "Your team is not qualified to go to the next round, but you can still apply to Round 1 through CVs Screening.", "vi": "Đội của bạn chưa được chọn đi tiếp từ Vòng Sơ loại. Đội vẫn có thể đăng ký Vòng 1 qua hình thức xét CV."}'::jsonb
WHERE "id" = '0.5';
--> statement-breakpoint
UPDATE "rounds" SET "tagline" = '{"en": "The Star Gathering", "vi": "The Star Gathering"}'::jsonb,
	"description" = '{"en": "Apply with a CV for each of the three team members.", "vi": "Nộp CV của cả 3 thành viên để đăng ký xét tuyển."}'::jsonb,
	"elimination_message" = '{"en": "Your team is not qualified to go to the next round.", "vi": "Đội của bạn chưa được chọn vào vòng tiếp theo."}'::jsonb
WHERE "id" = '1';
--> statement-breakpoint
UPDATE "rounds" SET "tagline" = '{"en": "The Stellar Forge", "vi": "The Stellar Forge"}'::jsonb,
	"description" = '{"en": "Eligible teams are promoted by the organizers.", "vi": "Dành cho các đội được Ban tổ chức chọn vào Vòng 2."}'::jsonb,
	"elimination_message" = '{"en": "Your team is not qualified to go to the next round.", "vi": "Đội của bạn chưa được chọn vào vòng tiếp theo."}'::jsonb
WHERE "id" = '2';
--> statement-breakpoint
UPDATE "rounds" SET "tagline" = '{"en": "The Cosmic Blast", "vi": "The Cosmic Blast"}'::jsonb,
	"description" = '{"en": "Eligible Round 2 teams are promoted by the organizers.", "vi": "Dành cho các đội vượt qua Vòng 2 và được chọn vào Vòng thực chiến."}'::jsonb,
	"elimination_message" = '{"en": "Your team is not qualified to go to the next round.", "vi": "Đội của bạn chưa được chọn vào vòng tiếp theo."}'::jsonb
WHERE "id" = '3';
--> statement-breakpoint
UPDATE "rounds" SET "tagline" = '{"en": "Mini Case", "vi": "Mini Case"}'::jsonb,
	"description" = '{"en": "For teams promoted to Mini Case.", "vi": "Dành cho các đội đã được chọn vào Mini Case."}'::jsonb,
	"elimination_message" = '{"en": "Your team is not qualified to go to the next round.", "vi": "Đội của bạn chưa được chọn vào vòng tiếp theo."}'::jsonb
WHERE "id" = '4';
--> statement-breakpoint
UPDATE "rounds" SET "tagline" = '{"en": "Final Slide Presentation", "vi": "Final Slide Presentation"}'::jsonb,
	"description" = '{"en": "For teams promoted to Final Slide Presentation.", "vi": "Dành cho các đội đã được chọn vào Final Slide Presentation."}'::jsonb,
	"elimination_message" = '{"en": "Your team is not qualified to go to the next round.", "vi": "Đội của bạn chưa được chọn vào vòng tiếp theo."}'::jsonb
WHERE "id" = '5';
