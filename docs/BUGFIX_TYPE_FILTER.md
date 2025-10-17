# Bug Fix: Type Filter Error

## Issue
When using the type filter (Service/Incident), the API was throwing a Prisma validation error:
```
Unknown argument `type`. Available options are marked with ?.
```

## Root Cause
The code was trying to filter by `type` as if it was a direct column in the `Request` table:
```typescript
if (type) {
  whereClause.type = type;  // ❌ WRONG - 'type' is not a column
}
```

However, `type` is actually stored in the `formData` JSON field (field ID 4), not as a direct column.

## Fix
Updated the filtering logic to use the correct JSON path:
```typescript
if (type && type !== 'all') {
  if (!whereClause.AND) {
    whereClause.AND = [];
  } else if (!Array.isArray(whereClause.AND)) {
    whereClause.AND = [whereClause.AND];
  }
  
  whereClause.AND.push({
    formData: {
      path: ['4'], // Field ID 4 is the type field
      string_contains: type,
      mode: 'insensitive'
    }
  });
}
```

## Files Modified
- `app/api/requests/route.ts` - Fixed type filtering logic

## Testing
1. Open the technician requests page
2. Click "Add Filters"
3. Select "Type: Service" or "Type: Incident"
4. Click "Apply Filters"
5. Should now work without errors

## Related
This is consistent with how we filter other formData fields:
- Field 2: Priority
- Field 4: Type (Service/Incident)
- Field 8: Subject
- Field 9: Description
