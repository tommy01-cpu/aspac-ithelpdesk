# Feature: Expanded Request Filtering

## Overview
Expanded the request filtering capabilities in the technician requests page to include 5 additional filter options: Requester, Department, Template, Service Category, and Technician (previously added). This provides comprehensive filtering capabilities for technicians to quickly find and manage requests.

## Date
January 27, 2025

## Implementation Details

### New Filter Options
1. **Requester Filter** - Filter requests by the user who created them
2. **Department Filter** - Filter requests by the requester's department
3. **Template Filter** - Filter requests by the request template used
4. **Service Category Filter** - Filter requests by the service category
5. **Technician Filter** - Filter requests by assigned technician (previously implemented)

### Files Modified

#### 1. Filter Dialog Component
**File**: `components/technician/requests-filter-dialog.tsx`

**Changes**:
- Extended `FilterValues` interface to include:
  - `requesterId?: string`
  - `departmentId?: string`
  - `templateId?: string`
  - `categoryId?: string`
  - `assignedTechnicianId?: string` (existing)

- Added state management for dropdown data:
  ```typescript
  const [users, setUsers] = useState<Array<{ id: number; emp_fname: string; emp_lname: string }>>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; departmentName: string }>>([]);
  const [templates, setTemplates] = useState<Array<{ id: number; templateName: string }>>([]);
  const [categories, setCategories] = useState<Array<{ id: number; categoryName: string }>>([]);
  const [technicians, setTechnicians] = useState<Array<{ id: number; user: { emp_fname: string; emp_lname: string } }>>([]);
  ```

- Added fetch functions to populate dropdowns:
  - `fetchTechnicians()` - from `/api/technicians`
  - `fetchUsers()` - from `/api/users`
  - `fetchDepartments()` - from `/api/departments`
  - `fetchTemplates()` - from `/api/templates`
  - `fetchCategories()` - from `/api/categories`

- Added 5 new dropdown UI components in the dialog:
  - Each dropdown includes loading state
  - "All [Type]" option for no filtering
  - Dynamic options populated from API
  - Properly integrated with form state management

#### 2. Main Requests Page
**File**: `app/technician/requests/page.tsx`

**Changes**:
- Extended `FilterValues` interface to match dialog component

- Added Map states for filter name display:
  ```typescript
  const [technicianNames, setTechnicianNames] = useState<Map<string, string>>(new Map());
  const [requesterNames, setRequesterNames] = useState<Map<string, string>>(new Map());
  const [departmentNames, setDepartmentNames] = useState<Map<string, string>>(new Map());
  const [templateNames, setTemplateNames] = useState<Map<string, string>>(new Map());
  const [categoryNames, setCategoryNames] = useState<Map<string, string>>(new Map());
  ```

- Updated `fetchRequests()` to include new query parameters:
  ```typescript
  if (activeFilters.assignedTechnicianId) params.append('assignedTechnicianId', activeFilters.assignedTechnicianId);
  if (activeFilters.requesterId) params.append('requesterId', activeFilters.requesterId);
  if (activeFilters.departmentId) params.append('departmentId', activeFilters.departmentId);
  if (activeFilters.templateId) params.append('templateId', activeFilters.templateId);
  if (activeFilters.categoryId) params.append('categoryId', activeFilters.categoryId);
  ```

- Added comprehensive useEffect hook to fetch filter display names:
  - Fetches requester names from `/api/users`
  - Fetches department names from `/api/departments`
  - Fetches template names from `/api/templates`
  - Fetches category names from `/api/categories`
  - Uses Map-based caching to avoid redundant fetches
  - Updates only when filter values change

- Added 4 new filter chip displays:
  ```tsx
  {activeFilters.requesterId && (
    <Badge variant="secondary" className="gap-1">
      Requester: {requesterNames.get(activeFilters.requesterId) || `ID: ${activeFilters.requesterId}`}
      <X className="h-3 w-3 cursor-pointer hover:text-red-600" onClick={() => handleRemoveFilter('requesterId')} />
    </Badge>
  )}
  ```
  - Similar chips for department, template, and category
  - Each displays human-readable names from the Maps
  - Includes remove button (X icon)
  - Falls back to "ID: {id}" if name not found

#### 3. All Requests API Endpoint
**File**: `app/api/requests/route.ts`

**Changes**:
- Added query parameter extraction:
  ```typescript
  const requesterId = searchParams.get('requesterId');
  const templateId = searchParams.get('templateId');
  const categoryId = searchParams.get('categoryId');
  ```
  Note: `departmentId` was already being extracted for department head filtering

- Added filtering logic for each new filter:

  **Requester Filter** (after assignedTechnicianId filter):
  ```typescript
  if (requesterId && requesterId !== 'all') {
    if (!whereClause.AND) whereClause.AND = [];
    else if (!Array.isArray(whereClause.AND)) whereClause.AND = [whereClause.AND];
    
    const reqId = parseInt(requesterId);
    whereClause.AND.push({
      userId: reqId
    });
  }
  ```

  **Department Filter**:
  ```typescript
  if (departmentId && departmentId !== 'all') {
    if (!whereClause.AND) whereClause.AND = [];
    else if (!Array.isArray(whereClause.AND)) whereClause.AND = [whereClause.AND];
    
    const deptId = parseInt(departmentId);
    whereClause.AND.push({
      user: {
        userDepartment: {
          id: deptId
        }
      }
    });
  }
  ```

  **Template Filter**:
  ```typescript
  if (templateId && templateId !== 'all') {
    if (!whereClause.AND) whereClause.AND = [];
    else if (!Array.isArray(whereClause.AND)) whereClause.AND = [whereClause.AND];
    
    const tmpId = parseInt(templateId);
    whereClause.AND.push({
      templateId: tmpId
    });
  }
  ```

  **Service Category Filter**:
  ```typescript
  if (categoryId && categoryId !== 'all') {
    if (!whereClause.AND) whereClause.AND = [];
    else if (!Array.isArray(whereClause.AND)) whereClause.AND = [whereClause.AND];
    
    const catId = parseInt(categoryId);
    whereClause.AND.push({
      template: {
        categoryId: catId
      }
    });
  }
  ```

- Updated debug logging to include new parameters

#### 4. Technician Requests API Endpoint
**File**: `app/api/technician/requests/route.ts`

**Changes**:
- Added query parameter extraction:
  ```typescript
  const requesterId = searchParams.get('requesterId');
  const templateId = searchParams.get('templateId');
  const categoryId = searchParams.get('categoryId');
  ```
  Note: `departmentId` was already extracted

- Added filtering logic to the conditions array (before "Combine all conditions"):

  **Requester Filter**:
  ```typescript
  if (requesterId && requesterId !== 'all') {
    conditions.push({
      userId: parseInt(requesterId)
    });
  }
  ```

  **Department Filter**:
  ```typescript
  if (departmentId && departmentId !== 'all') {
    conditions.push({
      user: {
        userDepartment: {
          id: parseInt(departmentId)
        }
      }
    });
  }
  ```

  **Template Filter**:
  ```typescript
  if (templateId && templateId !== 'all') {
    conditions.push({
      templateId: parseInt(templateId)
    });
  }
  ```

  **Service Category Filter**:
  ```typescript
  if (categoryId && categoryId !== 'all') {
    conditions.push({
      template: {
        categoryId: parseInt(categoryId)
      }
    });
  }
  ```

- Updated debug logging to include new parameters

## Database Relationships

### Filter Field Mappings

| Filter | Field Name | Database Relation | Query Path |
|--------|-----------|-------------------|------------|
| Requester | requesterId | `request.userId` | Direct column |
| Department | departmentId | `request.user.userDepartment.id` | 2-level relation |
| Template | templateId | `request.templateId` | Direct column |
| Category | categoryId | `request.template.categoryId` | 1-level relation |
| Technician | assignedTechnicianId | `request.formData['assignedTechnicianId']` | JSON field |

### Prisma Relations Required

All filtering leverages existing Prisma relations:
```prisma
model request {
  userId     Int
  templateId Int
  user       users    @relation(fields: [userId], references: [id])
  template   templates @relation(fields: [templateId], references: [id])
}

model users {
  department     Int?
  userDepartment userdepartments? @relation(fields: [department], references: [id])
}

model templates {
  categoryId Int?
  category   servicecategory? @relation(fields: [categoryId], references: [id])
}
```

## API Endpoints Used

1. **`/api/technicians`** - Fetch all active technicians
2. **`/api/users`** - Fetch all users for requester filter
3. **`/api/departments`** - Fetch all departments
4. **`/api/templates`** - Fetch all request templates
5. **`/api/categories`** - Fetch all service categories

## Filter Behavior

### "All" Option
- Each dropdown includes an "All [Type]" option
- When "All" is selected, the filter is not applied
- Value is stored as `'all'` in state
- API checks `filter !== 'all'` before applying filter condition

### Filter Combinations
- All filters work together using AND logic
- Multiple filters can be active simultaneously
- Filters combine with existing filters (status, type, priority, dates, search)
- Performance remains optimal due to batch query optimization

### Filter Persistence
- Filters persist during the session
- Displayed as removable chips above the request list
- Each chip shows human-readable name (not ID)
- Click X icon to remove individual filters
- "Clear All" button removes all active filters

## User Experience Improvements

### Filter Display
- Filter chips show meaningful names instead of IDs
- Example: "Requester: John Doe" instead of "Requester: 123"
- Fallback to ID display if name fetch fails
- Consistent visual design across all filter types

### Loading States
- Each dropdown shows loading state while fetching data
- Prevents interaction until data is loaded
- Maintains UI responsiveness

### Data Fetching Optimization
- Name data is fetched on-demand when filters are applied
- Map-based caching prevents redundant API calls
- Only fetches names for active filter values
- Separate useEffect hooks for independent fetching

## Performance Considerations

### Query Optimization
- All filters integrate with existing batch query optimization
- No additional N+1 query issues introduced
- Maintains 3-query pattern for `/api/requests` endpoint
- Maintains 2-query pattern for `/api/technician/requests` endpoint

### Filter Indexing
Database indexes should exist on:
- `request.userId` (requester filter)
- `request.templateId` (template filter)
- `users.department` (department filter)
- `templates.categoryId` (category filter)

### Network Efficiency
- Filter dropdowns fetch data once on dialog open
- Name Maps cache results to avoid re-fetching
- Query parameters are URL-encoded for bookmarkability

## Testing Recommendations

1. **Single Filter Testing**
   - Test each filter individually
   - Verify correct filtering results
   - Check filter chip displays correct name

2. **Combined Filter Testing**
   - Test multiple filters together
   - Verify AND logic works correctly
   - Test with all 10+ filters active simultaneously

3. **Edge Cases**
   - Filter by user with no department
   - Filter by template with no category
   - Filter with empty result sets
   - Remove filters in various orders

4. **Performance Testing**
   - Monitor database connection pool
   - Verify query count remains optimal
   - Test with large datasets (1000+ requests)
   - Check page load times with multiple active filters

5. **UI/UX Testing**
   - Verify dropdown loading states
   - Test filter chip removal
   - Test "Clear All" functionality
   - Verify name fallback to ID works

## Future Enhancements

1. **Filter Presets**
   - Save commonly used filter combinations
   - Quick-apply saved filters
   - Share filter presets with team

2. **Advanced Filters**
   - Date range presets (last 7 days, last month)
   - Multi-select for filters (select multiple departments)
   - Exclude filters (NOT logic)

3. **Filter Analytics**
   - Track most-used filters
   - Suggest filters based on usage patterns
   - Export filtered results to CSV/Excel

4. **Filter Persistence**
   - Remember filters between sessions
   - User-specific default filters
   - URL-based filter sharing

## Related Documentation
- `FILTER_OPTIMIZATION.md` - Initial server-side filtering implementation
- `FEATURE_TECHNICIAN_FILTER.md` - Technician filter feature
- `PERFORMANCE_OPTIMIZATION_N_PLUS_ONE.md` - Query optimization strategy
- `DATABASE_SINGLE_SOURCE_OF_TRUTH.md` - Data integrity patterns

## Validation Checklist
- [x] Filter dialog UI complete with 5 new dropdowns
- [x] FilterValues interface extended in both components
- [x] State management for dropdown data in dialog
- [x] Fetch functions for all dropdown data sources
- [x] API query parameters added to both endpoints
- [x] Filter name Maps added to page component
- [x] useEffect hook for fetching filter display names
- [x] Filter chips added for all 4 new filters
- [x] Backend filtering logic in `/api/requests`
- [x] Backend filtering logic in `/api/technician/requests`
- [x] Query parameter extraction in both endpoints
- [x] TypeScript type safety maintained
- [x] No compilation errors
- [x] Documentation created
