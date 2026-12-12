import { createListingPage } from './listings-shared.js';
import { where } from './firebase-config.js';

createListingPage({
  extraConstraints: [where('listingType', '==', 'sale')],
  emptyMsg: 'Không tìm thấy bất động sản phù hợp với bộ lọc.',
  countLabel: 'bất động sản đã tải'
});
