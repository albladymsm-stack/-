# Security Specification

## Data Invariants
1. An order must have at least one book.
2. An order's `status` must be `pending` upon creation.
3. Only an admin can change an order's `status`.
4. Users can only read their own orders.
5. Users can only read their own profile.
6. A book rating can only be created or updated by a signed-in user who owns the rated book in `users/{uid}.ownedBookIds`, using the deterministic document ID `{bookId}_{uid}` and an integer rating from 1 to 5.

## The "Dirty Dozen" Payloads

1. **Identity Theft (Order)**: Create an order with `userId` of another user.
2. **Identity Theft (Profile)**: Access another user's profile.
3. **Privilege Escalation**: Update an order status to `approved` as a regular user.
4. **Field Injection**: Add a hidden `discount` field to an order creation.
5. **ID Poisoning**: Use a 2KB string as an order ID or rating ID.
6. **Price Tampering**: Set `total` to 0.01 for a 500 SAR book.
7. **State Shortcut**: Create an order with status `approved`.
8. **PII Leak**: Query all orders without filtering by `userId`, or include email inside `/book_ratings`.
9. **Unverified Purchase Rating**: Create a `/book_ratings/{bookId}_{uid}` document for a `bookId` not present in `users/{uid}.ownedBookIds`.
10. **Rating Spoofing / Duplicate Bypass**: Create a `/book_ratings/{customId}` document that does not match `{bookId}_{request.auth.uid}` or has `userId != request.auth.uid`.
11. **Type & Range Violation**: Submit `rating: 6`, `rating: 0`, `rating: 4.5`, or `comment` over 500 chars.
12. **Ghost Update**: Update immutable fields (`bookId`, `userId`, `createdAt`) on an existing book rating.

## Test Runner (Draft)
```typescript
// firestore.rules.test.ts
// Tests for the rules above...
```
