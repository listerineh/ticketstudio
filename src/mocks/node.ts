import { setupServer } from 'msw/node';
import { handlers } from './handlers.js';

/** The mocked gateway for Node: unit tests now, the BFF under Playwright in task 8. */
export const mockGateway = setupServer(...handlers);
