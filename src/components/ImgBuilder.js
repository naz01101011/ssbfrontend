import { SANITY } from './Client'
import { createImageUrlBuilder } from '@sanity/image-url'

const builder = createImageUrlBuilder({ projectId: SANITY.projectId, dataset: SANITY.dataset })

const urlFor = source => {
    return builder.image(source)
}

export default urlFor;
