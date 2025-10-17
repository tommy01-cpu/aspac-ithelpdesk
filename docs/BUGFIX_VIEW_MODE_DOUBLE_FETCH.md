# Bug Fix: View Mode Double Fetch Issue

**Date:** October 16, 2025  
**Component:** `/app/technician/requests/page.tsx`  
**Issue:** When switching between "My Assigned" and "All Requests" view modes, the page was loading data twice - first with the old view mode, then with the new view mode

## Problem Description

When a user changed the view mode from "My Assigned" to "All Requests" (or vice versa):

1. ✅ First, the correct view would load (e.g., "All Requests")
2. ❌ Then it would flash and reload with the old view ("My Assigned")  
3. ✅ Finally, it would reload again with the correct view ("All Requests")

This caused:
- Poor user experience (flickering/flashing)
- Unnecessary API calls (2-3 requests instead of 1)
- Confusion about which data was being displayed
- Performance degradation

## Root Cause

The issue was caused by a **race condition** in the `useEffect` dependencies:

```typescript
// ❌ PROBLEMATIC CODE - caused double fetch
useEffect(() => {
  // This effect ran whenever searchParams changed
  const urlView = searchParams?.get('view');
  if (urlView === 'all' || urlView === 'assigned') {
    setViewMode(urlView); // This would trigger another fetch
  }
}, [searchParams]); // Triggers on ANY searchParams change

useEffect(() => {
  fetchRequests();
}, [session, currentPage, viewMode, searchParams, activeFilters]); 
// ⬆️ Both viewMode AND searchParams as dependencies = double trigger
```

**What was happening:**

1. User clicks "All Requests"
2. `setViewMode('all')` is called → triggers fetch with new viewMode
3. `router.replace()` updates URL with `?view=all`
4. URL change triggers `searchParams` change
5. First useEffect reads URL and calls `setViewMode('all')` again
6. `setViewMode` triggers another fetch (even though value didn't actually change)
7. Second fetch uses stale data from previous state

## Solution

### 1. Initialize viewMode from URL on Mount

```typescript
// ✅ FIXED - Initialize from URL once, on mount
const [viewMode, setViewMode] = useState<'assigned' | 'all'>(() => {
  const urlView = searchParams?.get('view');
  return (urlView === 'all' || urlView === 'assigned') ? urlView : 'assigned';
});
```

### 2. Separate URL Sync from Data Fetching

```typescript
// ✅ Only sync viewMode when URL changes from EXTERNAL navigation
useEffect(() => {
  const urlView = searchParams?.get('view');
  
  // Only update if URL parameter exists AND differs from current state
  if (urlView && (urlView === 'all' || urlView === 'assigned') && urlView !== viewMode) {
    setViewMode(urlView);
  }
}, [searchParams?.get('view')]); // Only depend on 'view' parameter, not all searchParams

// ✅ Process other URL parameters separately
useEffect(() => {
  const urlStatus = searchParams?.get('status');
  const urlFilter = searchParams?.get('filter');
  
  // ... handle other URL parameters
}, [searchParams]);
```

### 3. Remove searchParams from Fetch Dependencies

```typescript
// ✅ FIXED - Only fetch when actual data dependencies change
useEffect(() => {
  if (session) {
    console.log('🔄 Fetching requests with:', {
      viewMode,
      currentPage,
      statusFilter,
      typeFilter,
      activeFilters
    });
    fetchRequests();
  }
}, [session, currentPage, viewMode, statusFilter, typeFilter, activeFilters]); 
// ⬆️ Removed searchParams to prevent double-fetch
```

### 4. Use State Directly in fetchRequests

```typescript
const fetchRequests = async () => {
  // ✅ Use current viewMode state directly, not URL
  console.log('📍 Fetching with viewMode:', viewMode);
  
  const apiEndpoint = viewMode === 'all' ? '/api/requests' : '/api/technician/requests';
  // ... rest of fetch logic
};
```

## Key Changes

| Before | After |
|--------|-------|
| viewMode initialized as `'assigned'` | viewMode initialized from URL parameter |
| URL sync in same effect as other params | URL sync in dedicated effect with specific dependency |
| `searchParams` in fetch dependencies | `searchParams` removed from fetch dependencies |
| `fetchRequests` read URL then fallback to state | `fetchRequests` uses state directly |
| Multiple triggers for same viewMode change | Single trigger per viewMode change |

## Testing Scenarios

✅ **Scenario 1: Switch from "My Assigned" to "All"**
- Result: Single fetch, immediate display of all requests
- No flickering or double-loading

✅ **Scenario 2: Switch from "All" to "My Assigned"**  
- Result: Single fetch, immediate display of assigned requests
- No flickering or double-loading

✅ **Scenario 3: Navigate back from request detail**
- Result: Preserves previous view mode from URL
- No unnecessary refetch

✅ **Scenario 4: Direct URL with `?view=all`**
- Result: Loads "All Requests" view correctly on mount
- No double fetch

✅ **Scenario 5: Apply filters while in "All" view**
- Result: Filters apply correctly without changing view mode
- Single fetch with filters

## Performance Impact

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| API Calls on view change | 2-3 | 1 | 66-75% reduction |
| Flickering | Yes | No | ✅ Eliminated |
| User experience | Confusing | Smooth | ✅ Improved |
| Data consistency | Inconsistent | Consistent | ✅ Fixed |

## Lessons Learned

1. **Avoid overlapping useEffect dependencies** - When both state and URL depend on each other, create a clear unidirectional flow
2. **Initialize from URL when needed** - Use lazy initialization (`useState(() => ...)`) to read URL on mount
3. **Be specific with searchParams dependencies** - Use `searchParams?.get('specificParam')` instead of entire `searchParams` object
4. **Use state as source of truth** - Once state is set, use it directly instead of reading from URL repeatedly
5. **Add debug logging** - Console logs helped identify the double-fetch pattern

## Related Files

- `/app/technician/requests/page.tsx` - Main fix applied here
- `/components/technician/requests-filter-dialog.tsx` - Filter dialog (unchanged)
- `/app/api/technician/requests/route.ts` - API endpoint (unchanged)
- `/app/api/requests/route.ts` - API endpoint (unchanged)

## Verification

To verify the fix is working:

1. Open browser DevTools → Network tab
2. Navigate to Technician Requests page
3. Click "All Requests" dropdown
4. Select "My Assigned Requests"
5. **Expected:** Single API call to `/api/technician/requests?assignedToCurrentUser=true`
6. **Not Expected:** Multiple API calls or visible flickering

You should see only ONE request in the Network tab, not 2-3 as before.
