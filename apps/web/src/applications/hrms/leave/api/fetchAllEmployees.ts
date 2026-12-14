import { fetchEmployees } from '../../employees/api/employeesApi';
import type { EmployeeListResponse } from '../../employees/api/employeesApi';

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

/** Every employee, for pickers. The list API caps a page at 100. */
export async function fetchAllEmployees(): Promise<EmployeeListResponse['data']> {
  const all: EmployeeListResponse['data'] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetchEmployees({ page, pageSize: PAGE_SIZE });
    all.push(...res.data);
    if (res.data.length < PAGE_SIZE) break;
  }
  return all;
}
