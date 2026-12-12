create table if not exists edits(
 seq bigserial primary key,room text not null,digest text not null,data text not null,
 unique(room,digest));
create index if not exists replay on edits(room,seq);
create table if not exists snapshots(
 id bigserial primary key,room text not null,author text not null,text text not null,
 created timestamptz not null default now());
create index if not exists versions on snapshots(room,id);
