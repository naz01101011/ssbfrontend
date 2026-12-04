import React, {useState, useEffect, useCallback} from 'react';
import SideBar from '../components/SideBar';
import { searchArticles } from '../data/articles';
import NewsList from '../components/NewsList';
import {Link} from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

const Search = (props) => {
    const term = props.location.state?.term || ''

    const [loaded, setLoaded] = useState(false);
    const [results, setResults] = useState([]);

    const search = useCallback(() => {
        if (!term.trim()) {
            setResults([])
            setLoaded(true)
            return
        }

        // Sanity and the archive, merged (src/data/articles.js)
        searchArticles(term)
        .then(res => {
            setResults(res)
            setLoaded(true)
        })
        .catch(() => {
            setResults([])
            setLoaded(true)
        })
    }, [term]);

    useEffect(() => {
        search();
    }, [search])

    return (
        <main className='container'>
            <Helmet>
                <title>Căutare – Știri de Sibiu</title>
                <meta name="robots" content="noindex" />
            </Helmet>
            <div>
              <span><Link to='/'>Știri de Sibiu</Link> › Căutare</span>
                <div>
                    <h1 className='title-h3'>Rezultate</h1>
                    <h6>Ai căutat termenul: "{term}"</h6>
                </div>
                <div className='row section'>
                    <div className='col s12 m8'>
                    {loaded ? (
                        <div>
                            <NewsList list={results} images='false'/>
                        </div>
                    ) : (
                        <div>
                            <h4 className='center'>Caut știrile...</h4>
                        </div>
                    )}
                    </div>
                    <div className='col s12 m4'>
                        <SideBar/>
                    </div>
                </div>
            </div>
        </main>
    )
}

export default Search;
