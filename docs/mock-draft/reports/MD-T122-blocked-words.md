# MD-T122: blocked words list

- Saved the owner's 13 entry list through /admin/mock-draft (Save words). The page answered "Saved. 13 words are blocked."
- Read-only check of mock_draft_settings (row id global): 13 entries stored, 13 distinct, all 13 match the owner's list.
- Mock drafts switch: still on, on the page and in the stored row (feature.enabled true).
- The empty-list warning is gone from the admin page.
- The field was empty before the save. No other setting was changed. No SQL writes, no code edits.
