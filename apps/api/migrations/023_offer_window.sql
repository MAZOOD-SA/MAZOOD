-- مدة استقبال العروض (القرار ٦٨، docs/plans/launch-readiness.md البند ج٣).
-- offers_until: بعده ما يستقبل عروض جديدة (لو عليه عرض واحد على الأقل). offer_limit: يقفل بعد هذا العدد.
-- الاثنين فاضيين = بدون تحديد (لين expires_at). المنطق في packages/shared/src/offer-window.ts.
ALTER TABLE requests
  ADD COLUMN offers_until timestamptz,
  ADD COLUMN offer_limit  integer CHECK (offer_limit BETWEEN 1 AND 50);
