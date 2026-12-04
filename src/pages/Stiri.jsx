import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getArticlesBetween } from "../data/articles";
import NewsList from "../components/NewsList";
import SideBar from "../components/SideBar";
import { Helmet } from 'react-helmet-async';
import { ArchiveCalendar } from "./Arhiva";
import { dayPath, rangeOf, today } from "../archiveDates.mjs";

// Today's articles (a day in Romania). Other days have their own pages,
// /arhiva/YYYY/MM/DD (src/pages/Arhiva.jsx); the calendar opens them.
const Stiri = () => {
  const [archive, setArchive] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [error, setError] = useState('');
  const day = today();

  useEffect(() => {
    const { start, end } = rangeOf({ kind: 'day', ...today() });
    // Sanity and the archive, merged (src/data/articles.js)
    getArticlesBetween(start, end)
      .then((res) => {
        setArchive(res);
        setLoaded(true);
      })
      .catch((err) => {
        setHasError(true);
        setError(err);
      });
  }, []);

  if (hasError) {
    return (
      <main className="container section">
        <h3>Error!</h3>
        <p>{String(error)}</p>
      </main>
    )
  }

  return (
    <main className="container">
            <Helmet>
                    <title>Știrile de azi – Știri de Sibiu</title>
                    <meta name="description" content="Toate știrile publicate azi de Știri de Sibiu. Alege o zi din calendar pentru știrile din arhivă." />
                    <link rel="canonical" href="https://www.stiridesibiu.ro/stiri" />
            </Helmet>
      {loaded ? (
        <div>
          <div className="row section">
            <div className="col s12 m8">
              <h1 className="title-h4">Știrile de azi</h1>
              <p className="archive-nav">
                <Link to={dayPath(day)}>Pagina zilei de azi</Link> · <Link to="/arhiva">Arhiva pe ani și luni</Link>
              </p>
              <NewsList list={archive} images="false" />
            </div>
            <div className="col s12 m4">
              <h5>Alege o zi</h5>
              <ArchiveCalendar value={new Date(day.y, day.m - 1, day.d)} />
              <SideBar />
            </div>
          </div>
        </div>
      ) : (
        <div>
          <h4 className="center">Aduc din arhivă...</h4>
        </div>
      )}
    </main>
  );
};

export default Stiri;
