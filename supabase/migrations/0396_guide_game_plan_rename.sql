-- Team Blueprint is now Game Plan. No guide row named it; the two review
-- product descriptions did. Safe to run again.
update public.products
set description = replace(description, 'Team Blueprint', 'Game Plan'),
    updated_at = now()
where description like '%Team Blueprint%';
