import { createListingPage } from './listings-shared.js';
import { where } from './firebase-config.js';

createListingPage({
  extraConstraints: [where('listingType', '==', 'rent')],
  emptyMsg: 'Không tìm thấy bất động sản cho thuê phù hợp.',
  countLabel: 'bất động sản cho thuê đã tải'
});
