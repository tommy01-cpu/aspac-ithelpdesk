# Feature: Technician Filter in Requests Page

**Date:** October 16, 2025  
**Component:** Requests Filter Dialog  
**Affected Files:** 
- `/components/technician/requests-filter-dialog.tsx`
- `/app/technician/requests/page.tsx`
- `/app/api/requests/route.ts`

## Overview

Added a **Technician Filter** to the requests filter dialog, allowing users to filter requests by assigned technician. This makes it easier to view requests assigned to specific technicians or find unassigned requests.

## Features

### 1. Technician Dropdown in Filter Dialog

- **Location:** Filter Dialog → "Assigned Technician" dropdown
- **Options:**
  - **All Technicians** - Show all requests (no filter)
  - **Unassigned** - Show only requests without assigned technician
  - **[Technician Names]** - List of all active technicians fetched from database

### 2. Active Filter Chip

When a technician filter is applied, an active filter chip appears showing:
- "Technician: [Technician Name]" for specific technician
- "Technician: Unassigned" for unassigned requests
- Click the X icon to remove the filter

### 3. API Integration

Both API endpoints now support technician filtering:
- `/api/requests` - For "All Requests" view
- `/api/technician/requests` - For "My Assigned" view (already had this)

## Technical Implementation

### 1. Filter Dialog Component

**File:** `/components/technician/requests-filter-dialog.tsx`

**Changes:**
```typescript
// Added to FilterValues interface
export interface FilterValues {
  // ... existing filters
  assignedTechnicianId?: string;  // NEW
}

// Added state for technicians
const [technicians, setTechnicians] = useState<Technician[]>([]);
const [loadingTechnicians, setLoadingTechnicians] = useState(false);

// Fetch technicians when dialog opens
useEffect(() => {
  if (open && technicians.length === 0) {
    fetchTechnicians();
  }
}, [open]);

// New technician dropdown
<Select
  value={filters.assignedTechnicianId || 'all'}
  onValueChange={(value) => updateFilter('assignedTechnicianId', value)}
>
  <SelectItem value="all">All Technicians</SelectItem>
  <SelectItem value="unassigned">Unassigned</SelectItem>
  {technicians.map((tech) => (
    <SelectItem key={tech.userId} value={tech.userId.toString()}>
      {tech.displayName}
    </SelectItem>
  ))}
</Select>
```

### 2. Page Component

**File:** `/app/technician/requests/page.tsx`

**Changes:**

**State Management:**
```typescript
// Added technician names map for displaying in filter chips
const [technicianNames, setTechnicianNames] = useState<Map<string, string>>(new Map());

// Fetch technician names when filter is applied
useEffect(() => {
  const fetchTechnicianName = async () => {
    if (activeFilters.assignedTechnicianId && 
        activeFilters.assignedTechnicianId !== 'unassigned' && 
        !technicianNames.has(activeFilters.assignedTechnicianId)) {
      const response = await fetch('/api/technicians');
      // Build name map...
    }
  };
  fetchTechnicianName();
}, [activeFilters.assignedTechnicianId]);
```

**API Query:**
```typescript
// Add technician filter to API query
if (activeFilters.assignedTechnicianId) {
  queryParams += `&assignedTechnicianId=${activeFilters.assignedTechnicianId}`;
}
```

**Active Filter Chip:**
```typescript
{activeFilters.assignedTechnicianId && (
  <Badge variant="secondary" className="gap-1">
    Technician: {activeFilters.assignedTechnicianId === 'unassigned' 
      ? 'Unassigned' 
      : (technicianNames.get(activeFilters.assignedTechnicianId) || `ID: ${activeFilters.assignedTechnicianId}`)}
    <X onClick={() => handleRemoveFilter('assignedTechnicianId')} />
  </Badge>
)}
```

### 3. API Route

**File:** `/app/api/requests/route.ts`

**Changes:**
```typescript
// Extract filter parameter
const assignedTechnicianId = searchParams.get('assignedTechnicianId');

// Apply filter to where clause
if (assignedTechnicianId && assignedTechnicianId !== 'all') {
  if (assignedTechnicianId === 'unassigned') {
    // Filter for unassigned requests
    whereClause.AND.push({
      OR: [
        {
          formData: {
            path: ['assignedTechnicianId'],
            equals: null
          }
        },
        {
          NOT: {
            formData: {
              path: ['assignedTechnicianId'],
              not: Prisma.JsonNull
            }
          }
        }
      ]
    });
  } else {
    // Filter by specific technician ID (handle both string and number)
    const techId = parseInt(assignedTechnicianId);
    whereClause.AND.push({
      OR: [
        {
          formData: {
            path: ['assignedTechnicianId'],
            equals: techId
          }
        },
        {
          formData: {
            path: ['assignedTechnicianId'],
            equals: techId.toString()
          }
        }
      ]
    });
  }
}
```

## Usage Examples

### Scenario 1: Find Unassigned Requests

1. Click "Filters & Search" button
2. Select "Assigned Technician" → "Unassigned"
3. Click "Apply Filters"
4. Result: Only requests without assigned technician are shown
5. Active chip shows: "Technician: Unassigned"

### Scenario 2: View Specific Technician's Requests

1. Click "Filters & Search" button
2. Select "Assigned Technician" → "John Doe"
3. Click "Apply Filters"
4. Result: Only requests assigned to John Doe are shown
5. Active chip shows: "Technician: John Doe"

### Scenario 3: Combine with Other Filters

1. Click "Filters & Search" button
2. Set filters:
   - Status: "Open"
   - Priority: "High"
   - Assigned Technician: "Jane Smith"
3. Click "Apply Filters"
4. Result: High priority open requests assigned to Jane Smith
5. Active chips show all three filters

## Data Flow

```
User Action
    ↓
Filter Dialog Opens
    ↓
Fetch Technicians from /api/technicians
    ↓
User Selects Technician
    ↓
Filter Applied → activeFilters.assignedTechnicianId set
    ↓
fetchRequests() called
    ↓
API Query: ?assignedTechnicianId=123
    ↓
API Filters Requests
    ↓
Results Displayed with Filter Chip
```

## Benefits

1. **Better Request Management**
   - Quickly find all requests assigned to a specific technician
   - Identify unassigned requests that need attention
   - Monitor workload distribution across technicians

2. **Improved Workflow**
   - Combine with other filters (status, priority, dates)
   - Persistent filter chips show active filters at a glance
   - Easy removal of individual filters

3. **User Experience**
   - Dropdown dynamically loads current technicians
   - Loading state prevents premature selection
   - Clear visual feedback with active filter chips

## Database Queries

The technician filter uses the existing `assignedTechnicianId` field stored in `formData` JSON:

```sql
-- Unassigned requests
SELECT * FROM request 
WHERE formData->>'assignedTechnicianId' IS NULL;

-- Specific technician (handles both string and number storage)
SELECT * FROM request 
WHERE formData->>'assignedTechnicianId' IN ('123', 123);
```

## Future Enhancements

Potential improvements:

1. **Multi-Select Technicians** - Allow filtering by multiple technicians at once
2. **Technician Groups** - Filter by support groups instead of individual technicians
3. **Quick Filters** - Pre-defined filter buttons like "My Team's Requests"
4. **Performance** - Cache technician list to reduce API calls
5. **Analytics** - Show request count next to each technician name

## Testing

### Test Cases

✅ **TC1: Load Technician List**
- Open filter dialog
- Verify technicians load from API
- Check loading state displays correctly

✅ **TC2: Filter by Unassigned**
- Select "Unassigned"
- Apply filter
- Verify only unassigned requests shown
- Check filter chip displays "Unassigned"

✅ **TC3: Filter by Specific Technician**
- Select a technician from dropdown
- Apply filter
- Verify only that technician's requests shown
- Check filter chip displays correct name

✅ **TC4: Combine Filters**
- Apply multiple filters including technician
- Verify all filters work together
- Check all filter chips display

✅ **TC5: Remove Filter**
- Apply technician filter
- Click X on filter chip
- Verify filter removed and requests reload

✅ **TC6: API Integration**
- Check network tab for correct query parameter
- Verify API returns filtered results
- Confirm batch query optimization still works

## Related Documentation

- [Filter Optimization](./FILTER_OPTIMIZATION.md) - Server-side filtering implementation
- [Performance Optimization](./PERFORMANCE_OPTIMIZATION_N_PLUS_ONE.md) - Batch query optimization
- [View Mode Fix](./BUGFIX_VIEW_MODE_DOUBLE_FETCH.md) - View mode state management

## Notes

- Technician filter works in both "My Assigned" and "All Requests" view modes
- The `/api/technician/requests` endpoint already supported this filter
- Added the same functionality to `/api/requests` for consistency
- Filter state persists across view mode changes
- Technician names are fetched on-demand to display in filter chips
