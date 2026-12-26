Reviewed: 77 files, 15513 lines. Skipped: nothing.

### Z01-1-PERF-01
- Category: Performance
- Severity: Medium
- Title: The admin home page downloads every account just to show ten
- What is wrong: Each time the admin home page opens, or its user list is paged, the site fetches every registered account from the sign-in service, 500 at a time and one batch after another, then sorts them and shows 10. This starts only after all the other figures on the page have loaded, so its time is added on top. The page gets slower as sign-ups grow, with no upper limit. Only the owner feels it.
- Location: app/admin/page.tsx:124-148, also app/admin/page.tsx:43-47 and 159-187
- Evidence: `for (let page = 1; ; page += 1) {` then `admin.auth.admin.listUsers({ page, perPage: USERS_FETCH_PAGE })`, followed by an in-memory sort and a slice of 10. The comment at lines 44-46 says this is deliberate because the sign-in service cannot sort. The loop sits after the Promise.all at lines 63-111. Lines 171-174 also ask storage for one signed picture link per user (up to 10 calls), where lib/user-identity.ts:170 already gets them all in one createSignedUrls call.
- How checked: code trace only
- Proposed fix: Read one page of accounts from account_signup_records, which already has an index on sign-up time (migration 0383), then look up only those 10 accounts. As a smaller first step, start the account read alongside the other reads and use createSignedUrls for the pictures.
- What the fix could break: Accounts with no sign-up record would be missing from the list until the existing backfill has been run, so compare the counts first. The smaller first step carries little risk.
- Needs database change: no
- Effort: medium
- Confidence: high that every account is read on each view; medium on severity, because the current number of accounts was not checked

### Z01-1-PERF-02
- Category: Performance
- Severity: Low
- Title: Signing in through Google or an email link waits on calls it could skip
- What is wrong: After a person signs in, the site asks the sign-in service who they are a second time, although the first answer already said so. It then reads their saved settings and their saved league format one after the other. The person waits on a blank redirect for all of it.
- Location: app/auth/callback/route.ts:52, 84-87, 156-160 and 173-177
- Evidence: `const { error } = await supabase.auth.exchangeCodeForSession(code);` drops the returned user, and line 87 then calls `supabase.auth.getUser()`, a network call.
- How checked: code trace only
- Proposed fix: Keep `data.user` from exchangeCodeForSession and use it in place of the getUser call. Read the format slug in the same query as the preferences through the foreign key, if one is defined.
- What the fix could break: Little. The user in the exchange answer comes straight from the sign-in service. Tests that mock getUser on this route would need updating, and the sign-in method and new-account checks should be retested for each provider.
- Needs database change: no
- Effort: small
- Confidence: high on the extra call; the time saved was not measured

### Z01-1-PERF-03
- Category: Performance
- Severity: Low
- Title: The admin order page loads a large library before it is needed
- What is wrong: The file upload control on the admin order page loads the full browser database library as soon as the page opens, even when no file is uploaded. The rest of the site loads this library only at the moment it is used. The order page is therefore heavier than it needs to be, which shows most on a phone.
- Location: components/admin/attachment-uploader.tsx:24, used at 28-31; reaches the page through components/admin/deliverable-editor.tsx:22 and app/admin/orders/[order_id]/page.tsx:46
- Evidence: `import { createClient } from "@/lib/supabase/client";` is the only static import of that module found by search in app, components and lib. Comments in the other callers give its size as 242 kB.
- How checked: code trace only
- Proposed fix: Remove the top-level import and use `const { createClient } = await import("@/lib/supabase/client")` inside the upload function, as app/my-beacon/profile/avatar-uploader.tsx:81 does.
- What the fix could break: The first upload starts slightly later, and a failed download of the library must show the same upload error message.
- Needs database change: no
- Effort: small
- Confidence: high on the import; the 242 kB figure comes from code comments, not a build

### Z01-1-PERF-04
- Category: Performance
- Severity: Low
- Title: The admin articles list sends the full text of 50 articles to the browser
- What is wrong: The articles list sends the complete text of every listed article to the browser, although only titles and labels show until one is opened. This makes the page larger and slower to load than it needs to be. Opening an article already makes a separate request for its details, and the text could arrive with that.
- Location: components/admin/beacon-brief/articles-manager.tsx:26, 87 and 107
- Evidence: `content_md: string | null;` is part of the ArticleRow type every row must carry, and `useState(article.content_md ?? "")` reads it only in the editor. The page that fills it is app/admin/beacon-brief/articles/page.tsx:86-89, limited to 50 rows.
- How checked: code trace only
- Proposed fix: Drop content_md from ArticleRow and from the page query, and return it from getArticleDetail, which the editor already calls when it opens.
- What the fix could break: The editor must not allow a save before the text has arrived, or an article could be overwritten with an empty body. Disable the body field and the save button until then.
- Needs database change: no
- Effort: small
- Confidence: high on the behavior; article lengths were not measured

### Z01-1-PERF-05
- Category: Performance
- Severity: Low
- Title: Typing in the edition review screen redraws the whole edition
- What is wrong: On the screen where the owner reviews a Brief edition, each key pressed in the rejection notes box makes the browser rebuild every section of the edition from its raw text. Typing in a section editor also rebuilds the saved version of that section. On a long edition or a slow device, typing could lag, which also affects screen reader echo.
- Location: components/admin/brief-desk/edition-review.tsx:502 and 869, with redraws at 250, 700, 722 and 749
- Evidence: `const [rejectNotes, setRejectNotes] = useState("");` lives in the component that renders every SectionView and ArticleMarkdown. components/beacon-brief/article-markdown.tsx:285 is a plain function with no memo, so its parser runs on each render.
- How checked: code trace only
- Proposed fix: Move the reject form and its notes state into a small component of its own, and wrap ArticleMarkdown in React.memo.
- What the fix could break: Very little. The reject form still needs the shared busy state and result message passed in.
- Needs database change: no
- Effort: small
- Confidence: medium, the redraw is certain from the code but no lag was measured

### Z01-1-PERF-06
- Category: Performance
- Severity: Low
- Title: The profile page makes its reads one after another
- What is wrong: The Edit profile page checks who the person is, then reads their profile, then reads their saved Sleeper account and its change limit, then asks for a picture link. The profile read and the Sleeper reads do not depend on each other, so one of these waits is avoidable.
- Location: app/my-beacon/profile/page.tsx:24-53
- Evidence: The user_preferences read at line 30 is awaited alone, and the saved handle and save limit are awaited together only after it finishes.
- How checked: code trace only
- Proposed fix: Put the profile read in the same Promise.all as the saved handle and save limit.
- What the fix could break: Almost nothing. Each read must keep its own failure handling.
- Needs database change: no
- Effort: small
- Confidence: high on the order of the reads; the saving is one database round trip

### Z01-1-PERF-07
- Category: Performance
- Severity: Low
- Title: Profile pictures are stored and shown at full upload size
- What is wrong: A person can upload a picture of up to 5 MB, and the site shows that original file in a box 80 pixels wide. The admin home page can show ten such files at 32 pixels each. The picture link also changes on every page load, so the browser is likely to download the picture again each time. On a phone connection this wastes data.
- Location: app/my-beacon/profile/avatar-uploader.tsx:10, 65-97 and 169-173; also app/admin/page.tsx:172-174 and 345
- Evidence: The chosen file is uploaded unchanged after a size and type check, and it is displayed through components/image-with-fallback.tsx, which renders a plain img element with no resizing. A new signed link is made on each render.
- How checked: code trace only
- Proposed fix: Shrink the picture in the browser before upload, for example to 256 by 256 pixels. That needs no change to where it is displayed.
- What the fix could break: Animated pictures would become still, and transparency is lost if the result is saved as JPEG. Pictures already uploaded stay large until replaced.
- Needs database change: no
- Effort: small
- Confidence: high that no resizing happens; medium on impact, because real picture sizes were not checked

### Z01-1-PERF-08
- Category: Performance
- Severity: Suggestion
- Title: The coupons page builds a full edit form for every coupon
- What is wrong: The admin coupons page builds a complete hidden edit form, with its own product list, for each coupon, open or not. Coupon codes issued with memberships add up over time, so the page will grow heavier for the owner.
- Location: components/admin/coupons-manager.tsx:356-389, form at 387
- Evidence: A CouponForm is rendered inside each closed details element, so all of its fields and state exist from page load. app/admin/orders/coupons/page.tsx:14 notes that "Codes issued with memberships add up".
- How checked: code trace only
- Proposed fix: Render CouponForm only once its details element has been opened.
- What the fix could break: Unsaved edits would be lost if the form is removed on close, so keep it in place after the first opening.
- Needs database change: no
- Effort: small
- Confidence: high on the behavior; the current number of coupons is unknown

Outside my piece
- lib/admin-auth.ts:47-64: requireAdmin does not appear to be cached per request, so the admin layout and each admin page both make the sign-in check and the admin lookup.
- app/admin/beacon-brief/articles/page.tsx:63-76 and 92-99: the player or team filter reads matching article ids with no paging, so it can stop at 1,000 rows, and then puts every id into one request address, which could become too long. Not tested.
