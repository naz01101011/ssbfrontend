import React from 'react';
import {Link} from 'react-router-dom';
import urlFor from '../components/ImgBuilder';
import SerializeDate from '../serializers/SerializeDate';
import SerializeText from '../serializers/SerializeText';
import AdsLeaderboard from '../components/AdsLeaderboard';
import LeadFill from './LeadFill';

const Highlight = (props) => {
    let highlightPost = props.data[0];
    // console.log(highlightPost)

    return (
        <div className='grey lighten-2'>
            <div className='container section'>
                <Link className='link' to={'/stiri/' + highlightPost.slug}>
                    <div className='row lead-row-l'>
                        <div className='col s12 m12 l7 lead-col'>
                            <span className='info grey lighten-4 deep-orange-text'>{SerializeDate(highlightPost.publishedAt)}  <span className='grey'>{highlightPost.authorName}</span></span>
                           
                            <h3 className="left-align highlight-title">
                                {highlightPost.title}
                            </h3>
                            {<div className='main-story-excerpt shortexcerpt'>
                                <SerializeText body={highlightPost.excerpt} id={highlightPost._id} />
                            </div>}
                            <LeadFill paragraphs={props.leads && props.leads[highlightPost._id]} />
                        </div>
                        <div className="col s12 m12 l5">
                            <img className='responsive-img' width={600} height={450} loading='lazy' src={urlFor(highlightPost.mainImage).width(600).height(450).fit('crop').crop('focalpoint').quality(30).url()} alt={highlightPost.mainImage.alt || highlightPost.title} />
                        </div>
                    </div>
                </Link>
            </div>
            <AdsLeaderboard position='large-mid-leaderboard' googleads='true'/>
        </div>
        
    )
}

export default Highlight;
