-- Room for 30 seconds even on a phone that won't record below 96,000 bits a second: 400 KB.
-- Only the size limit of the new voice messages changes. No other table is touched.
alter table public.voices
  drop constraint voices_audio_check,
  add constraint voices_audio_check check (octet_length(audio) between 1 and 409600);
